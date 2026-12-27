using System;
using System.Reflection;
using System.Text.RegularExpressions;

namespace SurTicketera {
 public sealed class ReleaseInfo {
  public string version {get;set;}
  public string sha256 {get;set;}
  public long bytes {get;set;}
  public bool available {get;set;}
  public string format {get;set;}
 }
 static class TicketeraUpdate {
  internal const string Manifest="/downloads/sur-ticketera-windows.json";
  internal static readonly Version Current=Assembly.GetExecutingAssembly().GetName().Version;
  internal static bool IsNew(ReleaseInfo release){
   Version version;
   return release!=null&&release.available&&release.format=="msi"
    &&Regex.IsMatch(release.version??"",@"\A\d{1,3}\.\d{1,3}\.\d{1,3}\z")
    &&Version.TryParse(release.version+".0",out version)&&version>Current
    &&Regex.IsMatch(release.sha256??"",@"\A[a-f0-9]{64}\z")&&release.bytes>0&&release.bytes<=64L*1024*1024;
  }
  // This method only checks release metadata. It never downloads or executes software.
  internal static ReleaseInfo Check(){
   var reply=SecureTransport.Request(Manifest,null,null);
   if(reply.Status!=200)throw new InvalidOperationException("No se pudo comprobar la actualización.");
   var release=Program.Json().Deserialize<ReleaseInfo>(reply.Body);
   return IsNew(release)?release:null;
  }
 }
}
