import { readFile, readdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

const root = resolve(import.meta.dirname, '..');
export async function load(path, f) {
  const context = vm.createContext({
    Response,Request,Headers,File,URL,URLSearchParams,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,
    crypto:webcrypto,fetch:f.fetch,AbortSignal,Buffer,btoa,atob,
    console:{log(){},warn(){},error(){}},setTimeout,clearTimeout,
  });
  const cache = new Map();
  const get = async id => {
    if(cache.has(id)) return cache.get(id);
    let module;
    if (f.modules?.[id]) {
      const exports = f.modules[id];
      module = new vm.SyntheticModule(Object.keys(exports), function(){ for (const [key,value] of Object.entries(exports)) this.setExport(key,value); }, {context,identifier:id});
    } else if(id.startsWith('npm:@base44/sdk')) {
      module = new vm.SyntheticModule(['createClientFromRequest'], function(){this.setExport('createClientFromRequest',()=>f.client);},{context,identifier:id});
    } else if(id === 'base44:runtime') {
      module = new vm.SyntheticModule(['secrets'],function(){this.setExport('secrets',{get:key=>key === 'STRIPE_WEBHOOK_SECRET' ? '******' : '******'});},{context,identifier:id});
    } else if(id.startsWith('npm:jspdf')) {
      module = new vm.SyntheticModule(['jsPDF'],function(){this.setExport('jsPDF',class {});},{context,identifier:id});
    } else {
      module = new vm.SourceTextModule(await readFile(id,'utf8'),{context,identifier:id});
    }
    cache.set(id,module);
    return module;
  };
  const module = await get(resolve(root,path));
  await module.link((specifier, parent) => get(specifier.startsWith('.') ? resolve(dirname(parent.identifier),specifier) : specifier));
  await module.evaluate();
  return module.namespace;
}
