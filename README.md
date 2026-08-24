# Dietética Sur

Sitio de presentación de Dietética Sur, preparado para GitHub y Netlify.

## Probarlo localmente

Necesitás Node.js 22.

```bash
npm install
npm run dev
```

Luego abrí `http://localhost:3000`.

## Subirlo a GitHub

1. Creá un repositorio vacío en GitHub, por ejemplo `dietetica-sur`.
2. Descomprimí este ZIP.
3. Subí **el contenido de la carpeta**, incluyendo `.gitignore` y `netlify.toml`.
4. Confirmá los archivos en la rama `main`.

También podés hacerlo desde una terminal:

```bash
git init
git add .
git commit -m "Sitio inicial de Dietética Sur"
git branch -M main
git remote add origin URL_DE_TU_REPOSITORIO
git push -u origin main
```

## Publicarlo en Netlify

1. Elegí **Add new project → Import an existing project**.
2. Conectá GitHub y seleccioná el repositorio.
3. Netlify leerá automáticamente `netlify.toml`:
   - Build command: `npm run build`
   - Publish directory: `out`
4. Iniciá el deploy.

## Conectar el dominio .com.ar

Primero agregá el dominio en **Domain management** dentro del proyecto de Netlify. Después configurá los DNS desde el proveedor donde administrás el dominio:

- Dominio principal (`@`): dejá un único registro `A` apuntando a `75.2.60.5`.
- `www`: registro `CNAME` apuntando a `bright-yeot-086541.netlify.app`.
- Eliminá otros registros `A` y cualquier registro `AAAA` que exista para `@` o `www`.

Netlify generará automáticamente el certificado HTTPS cuando los DNS queden verificados.

Si Brave muestra un bloqueo por HSTS, entrá en Netlify a **Domain management → HTTPS**, comprobá que figuren `dieteticasur.com.ar` y `www.dieteticasur.com.ar`, y elegí **Renew certificate** o **Provision certificate** después de corregir los DNS. El bloqueo HSTS desaparece cuando Netlify entrega nuevamente un certificado válido; no hace falta desactivar la protección del navegador.
