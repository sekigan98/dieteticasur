import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const bytes=await readFile(new URL('../public/downloads/Instalar-Dietetica-Sur-Ticketera.exe',import.meta.url));
await writeFile(new URL('../public/downloads/sur-ticketera-release.json',import.meta.url),JSON.stringify({version:'2.20.0',bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')},null,2)+'\n');
