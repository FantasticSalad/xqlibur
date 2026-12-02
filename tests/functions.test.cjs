// Every catalogued function, through the bundled server, the TextMate grammar and the
// Markdown highlighter: description, link and argument hint in hover, completion and
// signature help; argument-count warnings exactly where verified forms set a range; and
// function colouring. A release check, so a new function or form is covered automatically.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {fork}=require('node:child_process');
const {Registry,parseRawGrammar}=require('vscode-textmate');
const onig=require('vscode-oniguruma');
const {catalogue}=require('../.build/packages/core/index.js');
const {functionFact}=require('../.build/packages/core/reference.js');
const {hoverHelp}=require('../.build/packages/core/hover-help.js');
const {highlightXqlHtml}=require('../.build/packages/core/markdown.js');
const {decode}=require('./semantic-protocol.cjs');

const functions=catalogue.filter(symbol=>symbol.kind==='function');
const plain=value=>value.replaceAll('\\','');
const linksIn=value=>[...value.matchAll(/\[Supporting Documentation\]\(([^)]+)\)/g)].map(match=>match[1]);
const callable=fact=>fact.forms.filter(form=>form.invocation!=='infix');
const contextsOf=fact=>[...new Set(callable(fact).flatMap(form=>form.contexts))];
const call=(name,count)=>name+'('+Array(count).fill('1').join(', ')+')';
const probe=(context,name,count)=>context==='expression'?'alter result = '+call(name,count):context+' '+call(name,count)+' as result';
const prefix=context=>context==='expression'?'alter result = ':context+' ';

// The reference policy: warn only for verified functions whose applicable forms are all
// count-verified, and only for counts outside every form's range.
function rangesFor(fact,context) {
  if(fact.status!=='verified') return;
  const forms=callable(fact).filter(form=>form.contexts.includes('expression')||form.contexts.includes(context));
  if(!forms.length||forms.some(form=>form.validation!=='arityVerified')) return;
  const ranges=forms.map(form=>form.syntaxKind==='positional'&&form.arityKnown?
    {min:form.parameters.filter(p=>!p.optional).length,max:form.parameters.at(-1)?.repeat?Infinity:form.parameters.length}:
    form.syntaxKind==='special'&&!form.arityKnown?form.callCount:undefined);
  return ranges.every(Boolean)?ranges:undefined;
}

// Test queries found these listed functions don't run, or behave unlike their pages.
// Their help must keep saying so, whatever a later page review or index refresh brings.
const refusedByName=['max_by','min_by','atan','atan2','sinh','csch'];
const serverErrors=['power','cosh','tanh','acosh','atanh','coth'];
const observed={
  var:/sample variance/, regexcapture:/captured nothing in test queries/,
  is_known_private_ipv6:/An IPv4 address gives false/, bitwise_sright:/filling with zeros/,
  cosine_distance:/float arrays.*Integer arrays failed/, euclidean_distance:/float arrays.*Integer arrays failed/,
  greatest:/numbers\. Text is refused/, least:/numbers\. Text is refused/,
  approx_top:/JSON text/, json_path_extract:/an array.*the text false/,
  trim:/a set, not a prefix/, ltrim:/a set, not a prefix/, rtrim:/a set, not a suffix/,
  incidrlist:/no space after each comma/
};

test('help keeps what test queries found',()=>{
  for(const name of refusedByName)
    assert.ok(functionFact(name).summary.startsWith('Not supported in queries: test queries were refused with "Function '+name+' is not supported in xql."'),name);
  for(const name of serverErrors) assert.match(functionFact(name).summary,/^Failed in test queries with a server error/,name);
  for(const [name,pattern] of Object.entries(observed)) assert.match(functionFact(name).summary,pattern,name);
});

async function loadGrammar() {
  const wasm=fs.readFileSync(require.resolve('vscode-oniguruma/release/onig.wasm'));
  await onig.loadWASM(wasm.buffer.slice(wasm.byteOffset,wasm.byteOffset+wasm.byteLength));
  const registry=new Registry({onigLib:Promise.resolve({createOnigScanner:p=>new onig.OnigScanner(p),createOnigString:s=>new onig.OnigString(s)}),
    loadGrammar:async()=>parseRawGrammar(fs.readFileSync('syntaxes/xql.tmLanguage.json','utf8'),'xql.json')});
  return {registry,grammar:await registry.loadGrammar('source.cortex-xql')};
}

test('every function has its help, count warnings and colour',async t=>{
  const child=fork('dist/server.cjs',['--node-ipc'],{silent:true,windowsHide:true});
  t.after(()=>child.kill());
  let id=0,version=1;
  const pending=new Map(),notifications=[];
  child.on('message',message=>{
    if(message.id!==undefined) pending.get(message.id)?.(message);
    else notifications.push(message);
  });
  function request(method,params) {return new Promise((resolve,reject)=>{
    const current=++id,timer=setTimeout(()=>reject(new Error(method+' timed out')),5000);
    pending.set(current,message=>{clearTimeout(timer);pending.delete(current);message.error?reject(message.error):resolve(message.result);});
    child.send({jsonrpc:'2.0',id:current,method,params});
  });}
  const notify=(method,params)=>child.send({jsonrpc:'2.0',method,params});
  const uri='untitled:functions.xql';
  const {capabilities}=await request('initialize',{processId:process.pid,capabilities:{},rootUri:null});
  const legend=capabilities.semanticTokensProvider.legend;
  notify('initialized',{});
  notify('textDocument/didOpen',{textDocument:{uri,languageId:'cortex-xql',version,text:''}});
  const change=text=>notify('textDocument/didChange',{textDocument:{uri,version:++version},contentChanges:[{text}]});
  const at=character=>({textDocument:{uri},position:{line:0,character}});
  async function diagnosticsFor(text) {
    change(text);
    const wanted=version;
    for(let attempt=0;attempt<200;attempt++) {
      const published=notifications.find(n=>n.method==='textDocument/publishDiagnostics'&&n.params.uri===uri&&n.params.version===wanted);
      if(published) return published.params.diagnostics;
      await new Promise(resolve=>setTimeout(resolve,10));
    }
    throw new Error('no diagnostics for version '+wanted);
  }
  const {registry,grammar}=await loadGrammar();
  t.after(()=>registry.dispose());

  const undescribed=[],uncallable=[];
  let probes=0,warned=0;
  for(const symbol of functions) {
    const name=symbol.name,fact=functionFact(name);
    assert.ok(fact,name+' has a reference record');
    const override=hoverHelp['function:'+name];
    const description=override?.summary??fact.summary;
    if(!description) undescribed.push(name);
    const contexts=contextsOf(fact);
    if(fact.forms.length&&!contexts.length) uncallable.push(name);
    const home=contexts[0]??'expression',text=probe(home,name,1),offset=text.indexOf(name);

    change(text);
    const hover=await request('textDocument/hover',at(offset+1));
    assert.ok(hover,name+' hover');
    const shown=plain(hover.contents.value);
    if(description) assert.ok(shown.includes(description),name+' hover description');
    assert.deepEqual(linksIn(hover.contents.value),[override?.source??symbol.source],name+' hover link');
    if(contexts.length) assert.ok(shown.includes(name+'('),name+' hover argument hint');
    assert.doesNotMatch(shown,/\b\d{4}-\d{2}-\d{2}\b/,name+' hover date');

    const tokens=decode(text,await request('textDocument/semanticTokens/full',{textDocument:{uri}}),legend);
    const token=tokens.find(item=>item.character===offset);
    assert.equal(token?.type,'function',name+' semantic type');
    // A blocked record is not a callable built-in, so it keeps the plain function colour.
    assert.equal(token.modifiers.includes('defaultLibrary'),fact.status!=='blocked',name+' semantic library');
    assert.ok(highlightXqlHtml(text).includes('<span class="hljs-built_in">'+name+'</span>'),name+' Markdown colour');
    const lexical=grammar.tokenizeLine(text,null).tokens.find(item=>item.startIndex===offset);
    assert.ok(lexical?.scopes.includes('support.function.xql'),name+' grammar scope');

    for(const context of contexts.length?contexts:['expression']) {
      const typed=prefix(context)+name;
      change(typed);
      const items=await request('textDocument/completion',at(typed.length));
      const item=items.find(candidate=>candidate.label===name&&candidate.kind===3);
      assert.ok(item,name+' completion in '+context);
      if(fact.summary) {
        assert.ok(plain(item.documentation.value).includes(fact.summary),name+' completion description');
        assert.deepEqual(linksIn(item.documentation.value),[symbol.source],name+' completion link');
      }
    }

    for(const form of callable(fact)) {
      const context=form.contexts.includes('expression')?'expression':form.contexts[0];
      const typed=prefix(context)+name+'(';
      change(typed);
      const help=await request('textDocument/signatureHelp',at(typed.length));
      assert.ok(help?.signatures.length,name+':'+form.id+' signature help');
      assert.ok(help.signatures.some(signature=>signature.label.includes(name+'(')),name+':'+form.id+' signature label');
      for(const signature of help.signatures) {
        if(fact.summary) assert.ok(plain(signature.documentation.value).includes(fact.summary),name+' signature description');
        assert.equal(linksIn(signature.documentation.value).length,1,name+' signature link');
      }
    }

    for(const context of contexts) {
      const ranges=rangesFor(fact,context);
      const finite=ranges?.map(range=>range.max).filter(Number.isFinite)??[];
      const top=Math.max(3,...finite.map(max=>max+1),...(ranges??[]).map(range=>range.min+2));
      const stages=[],starts=[];
      for(let count=0;count<=top;count++) {
        const stage=probe(context,name,count);
        starts.push(stages.join(' | ').length+(stages.length?3:0)+stage.indexOf(name));
        stages.push(stage);
      }
      const findings=(await diagnosticsFor(stages.join(' | '))).filter(finding=>finding.code==='XQL302');
      const flagged=starts.flatMap((start,count)=>findings.some(finding=>finding.range.start.character===start)?[count]:[]);
      const expected=starts.flatMap((_,count)=>ranges&&!ranges.some(range=>count>=range.min&&count<=range.max)?[count]:[]);
      assert.deepEqual(flagged,expected,name+' argument-count warnings in '+context);
      assert.equal(findings.length,expected.length,name+' no stray warnings in '+context);
      probes+=starts.length;warned+=expected.length;
    }
  }
  // Only the reference page that is not a callable function lacks a description.
  assert.deepEqual(undescribed,['json_functions_reference']);
  t.diagnostic(functions.length+' functions; '+probes+' count probes, '+warned+' expected warnings; infix only: '+(uncallable.join(', ')||'none'));
  await request('shutdown',null);
  notify('exit',null);
});
