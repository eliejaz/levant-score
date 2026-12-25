import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'

function offlineBuild(){
  return {
    name:'offline-build',
    apply:'build',
    writeBundle({dir},bundle){
      const wasm=readFileSync(resolve(dir,'game_rules.wasm'))
      const version=new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports.engine_version()
      const files=['/index.html','/manifest.webmanifest','/favicon.svg','/game_rules.wasm?v='+version,
        ...Object.keys(bundle).filter(name=>name.startsWith('assets/')).sort().map(name=>'/'+name)]
      const worker=readFileSync('public/sw.js','utf8')
      const hash=createHash('sha256').update(worker).update(JSON.stringify(files))
      for(const file of files)hash.update(readFileSync(resolve(dir,file.slice(1).split('?')[0])))
      const cacheName='levant-score-local-'+hash.digest('hex').slice(0,16)
      writeFileSync(resolve(dir,'sw.js'),'self.offlineBuild='+JSON.stringify({cacheName,files})+'\n'+worker)
    }
  }
}

export default defineConfig({plugins:[react(),offlineBuild()]})
