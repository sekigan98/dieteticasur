using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace SurTicketera {
 public sealed class ReleaseInfo {
  public string version {get;set;}
  public string sha256 {get;set;}
  public long bytes {get;set;}
 }
 static class TicketeraUpdate {
  internal const string Manifest="/downloads/sur-ticketera-release.json";
  internal const string Installer="/downloads/Instalar-Dietetica-Sur-Ticketera.exe";
  internal static readonly Version Current=Assembly.GetExecutingAssembly().GetName().Version;
  internal static bool IsNew(ReleaseInfo release){
   Version version;
   return release!=null&&Regex.IsMatch(release.version??"",@"^\d{1,3}\.\d{1,3}\.\d{1,3}$")
    &&Version.TryParse(release.version+".0",out version)&&version>Current
    &&Regex.IsMatch(release.sha256??"","^[a-f0-9]{64}$")&&release.bytes>0&&release.bytes<=64L*1024*1024;
  }
  internal static bool Matches(string path,ReleaseInfo release){
   if(new FileInfo(path).Length!=release.bytes)return false;
   using(var stream=File.OpenRead(path))using(var sha=SHA256.Create())
    return String.Equals(BitConverter.ToString(sha.ComputeHash(stream)).Replace("-","").ToLowerInvariant(),release.sha256,StringComparison.Ordinal);
  }
  // Fixed first-party HTTPS endpoints. The existing bundled TLS verifier checks the CA and hostname;
  // the manifest's hash and length reject mixed releases and corrupted downloads.
  internal static string Check(){
   var reply=SecureTransport.Request(Manifest,null,null);
   if(reply.Status!=200)return null;
   var release=Program.Json().Deserialize<ReleaseInfo>(reply.Body);
   if(!IsNew(release))return null;
   string path=Path.Combine(Program.Root,"update-"+release.version+"-"+Guid.NewGuid().ToString("N")+".exe");
   try{
    SecureTransport.DownloadInstaller(path);
    if(!Matches(path,release))throw new InvalidOperationException("La actualización no coincide con la versión publicada.");
    return path;
   }catch{try{File.Delete(path);}catch{}throw;}
  }
  internal static void Run(string path){
   // The native installer waits for this process to release the existing singleton mutex.
   using(var process=Process.Start(new ProcessStartInfo(path,"--automatic-update"){UseShellExecute=false,WorkingDirectory=Program.Root,CreateNoWindow=true})){
    if(process==null)throw new InvalidOperationException("No se pudo iniciar la actualización.");
   }
  }
 }
}
