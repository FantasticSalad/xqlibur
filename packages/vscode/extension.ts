import * as vscode from 'vscode';
import {LanguageClient, TransportKind} from 'vscode-languageclient/node';
import {extendMarkdownIt} from '../core/markdown';
let client:LanguageClient|undefined;
const analysed=(document:vscode.TextDocument)=>document.languageId==='cortex-xql'||document.languageId==='yaml';
async function startClient(context:vscode.ExtensionContext):Promise<void> {
  if(client) return;
  // The server is shipped with the extension. Workspace contents cannot select code.
  const module=context.asAbsolutePath('dist/server.cjs');
  const discard:vscode.OutputChannel={name:'XQLibur',append:()=>{},appendLine:()=>{},replace:()=>{},clear:()=>{},show:()=>{},hide:()=>{},dispose:()=>{}};
  client=new LanguageClient('xqlibur','XQLibur',{run:{module,transport:TransportKind.ipc},debug:{module,transport:TransportKind.ipc}},{
    documentSelector:[{language:'cortex-xql'},{language:'yaml'}],
    markdown:{isTrusted:false,supportHtml:false},
    // Protocol traces include source text. Never honor workspace trace settings.
    outputChannel:discard,traceOutputChannel:discard
  });
  await client.start();
}
export async function activate(context:vscode.ExtensionContext):Promise<{extendMarkdownIt:typeof extendMarkdownIt}> {
  context.subscriptions.push({dispose:()=>{void client?.stop();}});
  // A Markdown preview also activates the extension, only to colour XQL code blocks. The
  // language server starts once an XQL or YAML document is open, not for every preview.
  if(vscode.workspace.textDocuments.some(analysed)) await startClient(context);
  else {
    const opened=vscode.workspace.onDidOpenTextDocument(document=>{
      if(!analysed(document)) return;
      opened.dispose();
      void startClient(context);
    });
    context.subscriptions.push(opened);
  }
  return {extendMarkdownIt};
}
export async function deactivate():Promise<void> {await client?.stop(); client=undefined;}
