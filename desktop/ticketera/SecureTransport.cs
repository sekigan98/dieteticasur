using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
namespace SurTicketera {
 static class SecureTransport {
  internal sealed class Reply {internal int Status;internal string Body;}
  // Curl config arrives on a private stdin pipe; tokens never appear in the command line.
  internal static string Quote(string value) {
   return "\""+value.Replace("\\","\\\\").Replace("\"","\\\"").Replace("\r","\\r").Replace("\n","\\n").Replace("\t","\\t")+"\"";
  }
  internal static string Explain(int exit){
   switch(exit){
    case 5:case 6:return "No se encuentra Dietética Sur en Internet. Revisá la conexión y la configuración de red.";
    case 7:return "No se pudo llegar a Dietética Sur. Revisá Internet o el firewall.";
    case 28:return "Dietética Sur tardó demasiado en responder. Volvé a intentar.";
    case 35:return "No se pudo establecer una conexión segura. Revisá Internet, fecha y hora.";
    case 51:case 60:case 77:return "No se pudo verificar el certificado de Dietética Sur. Revisá fecha y hora; si sigue, contactá soporte.";
    default:return "No se pudo comunicar con Dietética Sur (código "+exit+"). Volvé a intentar.";
   }
  }
  internal static Reply Parse(string output){
   int last=output.LastIndexOf('\n'),status;
   if(last<0||last>4*1024*1024||!Int32.TryParse(output.Substring(last+1).Trim(),out status)||status<100||status>599)
    throw new ConnectionException("La respuesta de Dietética Sur no es válida.",false);
   return new Reply{Status=status,Body=output.Substring(0,last)};
  }
  internal static void DownloadInstaller(string destination){
   string exe=Path.Combine(Program.Root,"sur-https.exe");
   var cfg=new StringBuilder();
   cfg.AppendLine("url = "+Quote(Program.Server+TicketeraUpdate.Installer));
   cfg.AppendLine("cacert = "+Quote("sur-ca.pem"));
   cfg.AppendLine("proto = \"=https\"");
   cfg.AppendLine("tlsv1.2");cfg.AppendLine("silent");cfg.AppendLine("show-error");cfg.AppendLine("fail");
   cfg.AppendLine("connect-timeout = 10");cfg.AppendLine("max-time = 120");cfg.AppendLine("max-filesize = 67108864");
   cfg.AppendLine("output = "+Quote(destination));
   var info=new ProcessStartInfo(exe,"-q --config -"){UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true,WorkingDirectory=Program.Root};
   foreach(string name in new[]{"SSLKEYLOGFILE","SSL_CERT_FILE","SSL_CERT_DIR","CURL_CA_BUNDLE","OPENSSL_CONF","OPENSSL_MODULES","HTTP_PROXY","HTTPS_PROXY","ALL_PROXY","NO_PROXY","http_proxy","https_proxy","all_proxy","no_proxy"})info.EnvironmentVariables.Remove(name);
   using(var process=Process.Start(info)){
    var stdout=process.StandardOutput.ReadToEndAsync();var stderr=process.StandardError.ReadToEndAsync();
    byte[] bytes=Encoding.UTF8.GetBytes(cfg.ToString());process.StandardInput.BaseStream.Write(bytes,0,bytes.Length);process.StandardInput.Close();
    if(!process.WaitForExit(125000)){try{process.Kill();}catch{}throw new ConnectionException(Explain(28),false);}
    stdout.GetAwaiter().GetResult();stderr.GetAwaiter().GetResult();
    if(process.ExitCode!=0)throw new ConnectionException(Explain(process.ExitCode),false);
   }
  }
  internal static Reply Request(string path,string json,string token){
   if(path!="/api/health"&&path!="/api/receipt-station/pair"&&path!="/api/receipt-station/poll"&&path!="/api/receipt-station/finish"&&path!=TicketeraUpdate.Manifest)throw new InvalidOperationException("Ruta no válida.");
   if(token!=null&&!Regex.IsMatch(token,"^[a-f0-9]{64}$"))throw new InvalidOperationException("Vinculación no válida.");
   string exe=Path.Combine(Program.Root,"sur-https.exe"),ca=Path.Combine(Program.Root,"sur-ca.pem");
   if(!File.Exists(exe)||!File.Exists(ca))throw new ConnectionException("Faltan componentes de Dietética Sur. Volvé a instalar la ticketera.",false);
   var cfg=new StringBuilder();
   cfg.AppendLine("url = "+Quote(Program.Server+path));
   cfg.AppendLine("cacert = "+Quote("sur-ca.pem"));
   cfg.AppendLine("proto = \"=https\"");
   cfg.AppendLine("tlsv1.2");cfg.AppendLine("silent");cfg.AppendLine("show-error");
   cfg.AppendLine("connect-timeout = 8");cfg.AppendLine("max-time = 20");cfg.AppendLine("max-filesize = 4194304");
   cfg.AppendLine("user-agent = \"SurTicketera/2.20.0\"");
   cfg.AppendLine("header = \"Accept: application/json\"");
   if(token!=null)cfg.AppendLine("header = "+Quote("Authorization: Bearer "+token));
   if(json!=null){cfg.AppendLine("request = \"POST\"");cfg.AppendLine("header = \"Content-Type: application/json; charset=utf-8\"");cfg.AppendLine("data-binary = "+Quote(json));}
   cfg.AppendLine("write-out = "+Quote("\n%{http_code}"));
   var info=new ProcessStartInfo(exe,"-q --config -"){UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true,StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8,WorkingDirectory=Program.Root};
   // Prevent inherited environment variables from changing certificate trust or writing TLS secrets.
   foreach(string name in new[]{"SSLKEYLOGFILE","SSL_CERT_FILE","SSL_CERT_DIR","CURL_CA_BUNDLE","OPENSSL_CONF","OPENSSL_MODULES"})info.EnvironmentVariables.Remove(name);
   // Do not send a Dietética Sur token through an implicit HTTP proxy. System proxy users can ask support.
   foreach(string name in new[]{"HTTP_PROXY","HTTPS_PROXY","ALL_PROXY","NO_PROXY","http_proxy","https_proxy","all_proxy","no_proxy"})info.EnvironmentVariables.Remove(name);
   try{using(var proc=Process.Start(info)){
    var read=proc.StandardOutput.ReadToEndAsync();var err=proc.StandardError.ReadToEndAsync();
    byte[] bytes=Encoding.UTF8.GetBytes(cfg.ToString());
    proc.StandardInput.BaseStream.Write(bytes,0,bytes.Length);proc.StandardInput.Close();
    if(!proc.WaitForExit(25000)){try{proc.Kill();}catch{}throw new ConnectionException(Explain(28),false);}
    err.GetAwaiter().GetResult();
    if(proc.ExitCode!=0)throw new ConnectionException(Explain(proc.ExitCode),false);
    return Parse(read.GetAwaiter().GetResult());
   }}catch(ConnectionException){throw;}catch{throw new ConnectionException("No se pudo iniciar la conexión segura de Dietética Sur. Reinstalá la ticketera.",false);}
  }
 }
}
