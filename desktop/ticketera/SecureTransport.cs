using System;
using System.IO;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;

namespace SurTicketera {
 static class SecureTransport {
  internal sealed class Reply {internal int Status;internal string Body;}
  const int MaxBytes=4*1024*1024;
  internal static bool AllowedPath(string path){
   return path=="/api/health"||path=="/api/receipt-station/pair"||path=="/api/receipt-station/poll"||path=="/api/receipt-station/finish"||path==TicketeraUpdate.Manifest;
  }
  internal static bool ValidToken(string token){return token==null||Regex.IsMatch(token,@"\A[a-f0-9]{64}\z");}
  internal static string ReadBody(Stream stream,long length){
   if(length>MaxBytes)throw new ConnectionException("La respuesta de Dietética Sur supera el tamaño permitido.",false);
   if(stream==null)return "";
   using(var data=new MemoryStream()){
    byte[] buffer=new byte[8192];int count;
    while((count=stream.Read(buffer,0,buffer.Length))>0){
     if(data.Length+count>MaxBytes)throw new ConnectionException("La respuesta de Dietética Sur supera el tamaño permitido.",false);
     data.Write(buffer,0,count);
    }
    return new UTF8Encoding(false,true).GetString(data.ToArray());
   }
  }
  static string Explain(WebExceptionStatus status){
   switch(status){
    case WebExceptionStatus.NameResolutionFailure:return "No se encuentra Dietética Sur en Internet. Revisá la red.";
    case WebExceptionStatus.ConnectFailure:return "No se pudo llegar a Dietética Sur. Revisá Internet.";
    case WebExceptionStatus.Timeout:return "Dietética Sur tardó demasiado en responder. Volvé a intentar.";
    case WebExceptionStatus.TrustFailure:case WebExceptionStatus.SecureChannelFailure:return "No se pudo verificar la conexión segura. Revisá fecha, hora y actualizaciones de Windows. No cambies certificados.";
    default:return "No se pudo comunicar con Dietética Sur. Volvé a intentar.";
   }
  }
  static Reply ReadResponse(HttpWebResponse response){
   using(response)using(var body=response.GetResponseStream())return new Reply{Status=(int)response.StatusCode,Body=ReadBody(body,response.ContentLength)};
  }
  internal static Reply Request(string path,string json,string token){
   if(!AllowedPath(path))throw new InvalidOperationException("Ruta no válida.");
   if(!ValidToken(token))throw new InvalidOperationException("Vinculación no válida.");
   // Windows validates the TLS certificate and hostname through its normal trust store.
   // No custom CA, external downloader, validation callback, or redirect of credentials.
   ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
   var req=(HttpWebRequest)WebRequest.Create(new Uri(Program.Server+path));
   req.AllowAutoRedirect=false;req.Timeout=20000;req.ReadWriteTimeout=15000;req.Proxy=null;
   req.UserAgent="SurTicketera/"+TicketeraUpdate.Current.ToString(3);req.Accept="application/json";
   if(token!=null)req.Headers[HttpRequestHeader.Authorization]="Bearer "+token;
   try {
    if(json!=null){
     byte[] bytes=Encoding.UTF8.GetBytes(json);
     req.Method="POST";req.ContentType="application/json; charset=utf-8";req.ContentLength=bytes.Length;
     using(var output=req.GetRequestStream())output.Write(bytes,0,bytes.Length);
    }
    try{return ReadResponse((HttpWebResponse)req.GetResponse());}
    catch(WebException ex){
     var response=ex.Response as HttpWebResponse;
     if(response==null)throw;
     return ReadResponse(response);
    }
   }catch(ConnectionException){throw;}
   catch(WebException ex){throw new ConnectionException(Explain(ex.Status),false);}
   catch(IOException){throw new ConnectionException("Se interrumpió la conexión con Dietética Sur. Volvé a intentar.",false);}
   catch(DecoderFallbackException){throw new ConnectionException("La respuesta de Dietética Sur no es válida.",false);}
   finally{req.Abort();}
  }
 }
}
