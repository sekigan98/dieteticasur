# Transporte HTTPS incluido en Dietética Sur · Ticketera

- `sur-https.exe`: curl 8.24.0, compilado estáticamente para x86 Win32 con MinGW-w64 y LibreSSL 4.4.1, sin dependencia de .NET. Fuentes: https://curl.se/download/curl-8.24.0.tar.xz y https://cdn.openbsd.org/pub/OpenBSD/LibreSSL/libressl-4.4.1.tar.gz. Licencias originales en esta carpeta.
- `sur-ca.pem`: autoridades raíz de Mozilla, generadas por curl (https://curl.se/docs/caextract.html), snapshot indicado en la cabecera, sujeto a MPL 2.0. Fuente de datos indicada en el propio archivo.
- El runtime .NET 4.8 es un componente oficial de Microsoft; el instalador nativo lo descarga solo si es necesario. No está incluido en el repositorio.

## Parámetros de reproducción (cross-compile Linux)

Compilar LibreSSL con MinGW-w64 x86, `--host=i686-w64-mingw32 --disable-shared --enable-static`, CFLAGS `-O2 -D_WIN32_WINNT=0x0601`. Instalar en un prefijo local (SSL). Compilar curl con el mismo compilador, CFLAGS y `LDFLAGS="-static -static-libgcc" LIBS="-lbcrypt -lcrypt32"`, usando:

```
./configure --host=i686-w64-mingw32 --disable-shared --enable-static \
 --with-openssl="$SSL" --without-zlib --without-brotli --without-zstd \
 --without-libpsl --without-nghttp2 --without-libidn2 --disable-ldap \
 --disable-ldaps --disable-ftp --disable-file --disable-dict --disable-telnet \
 --disable-tftp --disable-rtsp --disable-pop3 --disable-imap --disable-smtp \
 --disable-gopher --disable-mqtt --disable-smb --disable-manual \
 --without-ca-bundle --without-ca-path
make
i686-w64-mingw32-strip src/curl.exe
```

Establecer PKG_CONFIG_LIBDIR al directorio lib/pkgconfig del prefijo SSL. Copiar src/curl.exe como sur-https.exe. No activar la opción insecure. El asistente proporciona `sur-ca.pem` de manera explícita y limita el protocolo a HTTPS. Renovar el binario y las CA mediante actualizaciones de Dietética Sur.
