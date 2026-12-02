const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {Registry,parseRawGrammar}=require('vscode-textmate');
const onig=require('vscode-oniguruma');

// Set XQLIBUR_MARKDOWN_GRAMMAR to VS Code's markdown-basics/syntaxes/markdown.tmLanguage.json
// to test the injection against the real Markdown grammar.
test('Markdown injection scopes only fenced XQL blocks',{skip:!process.env.XQLIBUR_MARKDOWN_GRAMMAR},async()=>{
  const wasm=fs.readFileSync(require.resolve('vscode-oniguruma/release/onig.wasm'));
  await onig.loadWASM(wasm.buffer.slice(wasm.byteOffset,wasm.byteOffset+wasm.byteLength));
  const registry=new Registry({
    onigLib:Promise.resolve({createOnigScanner:p=>new onig.OnigScanner(p),createOnigString:s=>new onig.OnigString(s)}),
    getInjections:scope=>scope==='text.html.markdown'?['xqlibur.markdown.injection']:[],
    loadGrammar:async scope=>{
      const file={'xqlibur.markdown.injection':'syntaxes/markdown-injection.tmLanguage.json','source.cortex-xql':'syntaxes/xql.tmLanguage.json',
        'text.html.markdown':process.env.XQLIBUR_MARKDOWN_GRAMMAR}[scope];
      return file&&fs.existsSync(file)?parseRawGrammar(fs.readFileSync(file,'utf8'),file):null;
    }
  });
  const grammar=await registry.loadGrammar('text.html.markdown');
  let state=null;
  const lines=['**Line 38: HTTP status.**','','```xql','dataset = xdr_data','| filter action = "allow" // note','| comp count() as total by host','```',
    'After the block | filter plain','','~~~XQL','| alter x = lowercase(y)','~~~','','```python','| filter not_xql','```','','- item','  ```xql','  | filter nested','  ```'];
  const tokens=lines.map(line=>{const r=grammar.tokenizeLine(line,state);state=r.ruleStack;return r.tokens;});
  const scopesOf=(line,word)=>{const start=lines[line].indexOf(word);return tokens[line].find(t=>t.startIndex<=start&&t.endIndex>start)?.scopes??[];};
  const embedded=line=>tokens[line].some(t=>t.scopes.includes('meta.embedded.block.xql'));
  assert.ok(scopesOf(3,'dataset').includes('keyword.control.xql'),JSON.stringify(tokens[3]));
  assert.ok(scopesOf(4,'filter').includes('keyword.control.xql'));
  assert.ok(scopesOf(4,'"allow"').some(s=>s.startsWith('string.')));
  assert.ok(scopesOf(4,'// note').some(s=>s.startsWith('comment.')));
  assert.ok(scopesOf(5,'count').some(s=>/function/.test(s)));
  assert.ok(!embedded(6),'closing fence');
  assert.ok(!embedded(7),'text after the block');
  assert.ok(scopesOf(10,'alter').includes('keyword.control.xql'),'tilde fence, upper-case tag');
  assert.ok(!embedded(14),'other languages untouched');
  assert.ok(scopesOf(19,'filter').includes('keyword.control.xql'),'fence inside a list item');
});
