const {test}=require('node:test');
const assert=require('node:assert/strict');
const {highlightXqlHtml,isXqlFence,extendMarkdownIt,escapeHtml}=require('../.build/packages/core/markdown');

const unescape=html=>html.replace(/<span class="[a-z_-]+">|<\/span>/g,'')
  .replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&');

test('fence languages: xql and cortex-xql in any case, nothing else',()=>{
  for(const language of ['xql','XQL',' xql ','cortex-xql','Cortex-XQL']) assert.ok(isXqlFence(language),language);
  for(const language of ['','sql','yaml','xqlx','text',undefined]) assert.ok(!isXqlFence(language),String(language));
});

test('XQL blocks get the preview\'s standard classes for each role',()=>{
  const code='// note\ndataset = xdr_data\n| filter action contains "allow" and port > 443 or value = null\n| alter flag = if(lowercase(name) ~= "^x", true, false)\n| comp count() as total by host';
  const html=highlightXqlHtml(code);
  for(const [cls,text] of [['hljs-comment','// note'],['hljs-keyword','dataset'],['hljs-keyword','filter'],['hljs-keyword','contains'],
    ['hljs-keyword','and'],['hljs-keyword','or'],['hljs-number','443'],['hljs-literal','null'],['hljs-keyword','alter'],['hljs-built_in','if'],
    ['hljs-built_in','lowercase'],['hljs-string','&quot;^x&quot;'],['hljs-literal','true'],['hljs-keyword','comp'],['hljs-built_in','count'],
    ['hljs-keyword','as'],['hljs-keyword','by']])
    assert.ok(html.includes(`<span class="${cls}">${text}</span>`),cls+' '+text+'\n'+html);
  // Fields and dataset names stay uncoloured.
  for(const name of ['xdr_data','action','port','host','flag']) assert.ok(!new RegExp('>'+name+'</span>').test(html),name);
  assert.equal(unescape(html),code,'Highlighting never changes the text');
});

test('markup in a block is escaped and spans never nest',()=>{
  const code='| alter x = "<img src=x onerror=alert(1)>" // </span><script>\n| filter y = \'a&b\' and z = "\\"quoted\\""';
  const html=highlightXqlHtml(code);
  assert.ok(!/<img|<script|<\/span><\/span>/.test(html),html);
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.equal(unescape(html),code);
  assert.doesNotMatch(html,/<span class="[^"]*"><span/);
  for(const tag of html.match(/<[^>]*>/g)??[]) assert.match(tag,/^<span class="hljs-[a-z_]+">$|^<\/span>$/);
  assert.equal(escapeHtml('&<>"\''),'&amp;&lt;&gt;&quot;&#39;');
});

test('incomplete and oversized blocks still render as escaped text',()=>{
  for(const code of ['','| filter "unclosed','| alter x = lowercase(','/* open comment',' \n\t']) assert.equal(unescape(highlightXqlHtml(code)),code);
  const big='| filter a = 1\n'.repeat(80000);
  assert.equal(highlightXqlHtml(big+'x'.repeat(1024*1024)),escapeHtml(big+'x'.repeat(1024*1024)));
});

test('the markdown-it plugin handles XQL fences and passes everything else through',()=>{
  const calls=[];
  const md={options:{highlight:(code,language,attributes)=>{calls.push([code,language,attributes]);return 'previous:'+language;}}};
  assert.equal(extendMarkdownIt(md),md);
  assert.match(md.options.highlight('| filter a = 1','xql',''),/<span class="hljs-keyword">filter<\/span>/);
  assert.match(md.options.highlight('| filter a = 1','XQL',''),/hljs-keyword/);
  assert.equal(md.options.highlight('select 1','sql','x'),'previous:sql');
  assert.deepEqual(calls,[['select 1','sql','x']]);
  const bare={options:{highlight:null}};
  extendMarkdownIt(bare);
  assert.equal(bare.options.highlight('plain','text',''),'');
  assert.match(bare.options.highlight('| filter a = 1','xql',''),/hljs-keyword/);
});
