import {mkdir,copyFile} from 'node:fs/promises';
await mkdir('public',{recursive:true});
for(const f of ['app.js','auth.js','drive.js','finance.js','mono.js','index.html','privacy.html','style.css','sync.js','_headers'])await copyFile(f,'public/'+f);
