using System;
using System.IO;
using System.Text;
using System.Threading;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Windows.Forms;
using SurTicketera;

static class Checks {
 static void Assert(bool ok,string reason){if(!ok)throw new Exception(reason);}
 [STAThread] static void Main(){
  Assert(Program.Server=="https://dieteticasur.com.ar","Sur server preserved");
  Assert(Program.Root.EndsWith(Path.Combine("DieteticaSur","Ticketera")),"private folder preserved");
  Assert(Path.GetFileName(Program.SettingsPath)=="conexion.dat","connection file preserved");
  Assert(Path.GetFileName(Program.InstalledExe)=="Dietetica-Sur-Ticketera.exe","executable path preserved");
  Assert(Ticket.Test(58)[0].text=="DIETÉTICA SUR","Sur test branding");
  string binary=Environment.GetEnvironmentVariable("SUR_TEST_BINARY");
  if(!String.IsNullOrWhiteSpace(binary))Assert(FileVersionInfo.GetVersionInfo(binary).FileVersion==TicketeraUpdate.Current.ToString(),"application Windows file version");
  Assert(!Printers.Physical("Microsoft Print to PDF"),"PDF excluded");
  Assert(!Printers.Physical("Microsoft XPS Document Writer"),"XPS excluded");
  Assert(Printers.Physical("ETHEOS IMPTRM58"),"test model accepted");
  Assert(Printers.Suggest(new[]{"ETHEOS IMPTRM58","HP LaserJet"})=="ETHEOS IMPTRM58","unique thermal detected");
  Assert(Printers.Suggest(new[]{"POS-58","EPSON TM-T20"})==null,"multiple thermal queues require selection");
  Assert(Printers.Suggest(new[]{"Generic / Text Only"})=="Generic / Text Only","one installed physical queue");
  Assert(Printers.Suggest(new[]{"HP LaserJet","Brother printer"})==null,"multiple unrecognized physical queues require selection");
  Assert(Printers.Suggest(new string[0])==null,"no installed printers");
  Assert(Program.Valid(new Connection{id="f4a4e4aa-1111-4444-aaaa-111111111111",key=new string('a',64),format="58"}),"valid credentials");
  Assert(!Program.Valid(new Connection{id="f4a4e4aa-1111-4444-aaaa-111111111111",key=new string('a',16),format="58"}),"code is not token");
  Assert(!Program.Valid(new Connection{id="f4a4e4aa-1111-4444-aaaa-111111111111",key=new string('a',64),format="A4"}),"bad paper size");
  Assert(Ticket.Test(58)[1].text.Contains("58 mm"),"small roll test");
  Assert(Ticket.Test(80)[1].text.Contains("80 mm"),"wide roll test");
  Assert(Printers.IsGenericName("Generic / Text Only"),"generic queue");
  Assert(Printers.IsGenericName("Genérico / Solo texto"),"localized generic queue");
  Assert(!Printers.IsGenericName("HP LaserJet"),"no raw mode for office printer");
  Assert(Printers.SpoolerIssue(0x2)!=null,"Windows error detected");
  Assert(Printers.SpoolerIssue(0x80)!=null,"offline detected");
  Assert(Printers.SpoolerIssue(0x400)==null,"printing is not an error");
  Assert(SecureTransport.AllowedPath("/api/receipt-station/poll"),"poll route allowed");
  Assert(!SecureTransport.AllowedPath("https://another.example"),"external route rejected");
  Assert(!SecureTransport.AllowedPath("/downloads/Instalar-Dietetica-Sur-Ticketera.exe"),"no executable download");
  Assert(SecureTransport.ValidToken(new string('a',64)),"valid token");
  Assert(!SecureTransport.ValidToken(new string('a',64)+"\n"),"invalid token rejected");
  using(var stream=new MemoryStream(Encoding.UTF8.GetBytes("correcto")))Assert(SecureTransport.ReadBody(stream,8)=="correcto","UTF-8 reply");
  bool limited=false;try{using(var stream=new MemoryStream(new byte[4*1024*1024+1]))SecureTransport.ReadBody(stream,-1);}catch(ConnectionException){limited=true;}
  Assert(limited,"limit applies even without Content-Length");
  Assert(Program.BackgroundRequested(new[]{"--background"}),"startup flag");
  Assert(!Program.BackgroundRequested(new[]{"--after-install"}),"manual launch");
  Assert(Program.StartupCommand(@"C:\Users\Dietética Sur User\AppData\Local\Dietética Sur\Ticketera\Dietetica-Sur-Ticketera.exe").EndsWith("\" --background"),"quoted startup command");
  Assert(RawTicket.StripeHeader(48,128)[4]==48,"58 mm raster width");
  Assert(RawTicket.StripeHeader(72,128)[4]==72,"80 mm raster width");
  Assert(!TicketeraUpdate.IsNew(new ReleaseInfo{version="2.21.1",available=true,format="msi",sha256=new string('a',64),bytes=10}),"no downgrade");
  Assert(TicketeraUpdate.IsNew(new ReleaseInfo{version="2.22.2",available=true,format="msi",sha256=new string('a',64),bytes=10}),"new MSI release");
  Assert(!TicketeraUpdate.IsNew(new ReleaseInfo{version="2.22.2",available=false,format="msi",sha256=new string('a',64),bytes=10}),"pending release unavailable");
  Assert(!TicketeraUpdate.IsNew(new ReleaseInfo{version="2.22.2",available=true,format="exe",sha256=new string('a',64),bytes=10}),"legacy format rejected");
  Assert(!TicketeraUpdate.IsNew(new ReleaseInfo{version="2.22.2",available=true,format="msi",sha256="wrong",bytes=10}),"invalid hash rejected");
  Assert(!TicketeraUpdate.IsNew(new ReleaseInfo{version="2.22.2",available=true,format="msi",sha256=new string('a',64),bytes=100L*1024*1024}),"oversized release rejected");
  if(Environment.GetEnvironmentVariable("SUR_TEST_WINDOW")=="1"){
   Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
   using(var signal=new EventWaitHandle(false,EventResetMode.AutoReset))
   using(var form=new MainWindow()){
    bool everVisible=false;form.VisibleChanged+=(sender,args)=>{if(form.Visible)everVisible=true;};
    form.Start(true,signal);
    var watch=Stopwatch.StartNew();
    while(watch.ElapsedMilliseconds<800){Application.DoEvents();Thread.Sleep(20);}
    Assert(!form.Visible&&!everVisible,"background has never made window visible");
    signal.Set();watch.Restart();
    while(!form.Visible&&watch.ElapsedMilliseconds<3000){Application.DoEvents();Thread.Sleep(20);}
    Assert(form.Visible,"manual activation opens existing window");
    string screenshot=Environment.GetEnvironmentVariable("SUR_TEST_SCREENSHOT");
    if(!String.IsNullOrWhiteSpace(screenshot)){
     using(var bitmap=new Bitmap(form.Width,form.Height)){
      form.DrawToBitmap(bitmap,new Rectangle(Point.Empty,form.Size));
      bitmap.Save(screenshot,ImageFormat.Png);
     }
    }
    form.Close();
    Assert(!form.Visible&&!form.IsDisposed,"close keeps tray active");
   }
  }
  Console.WriteLine("Ticketera checks passed.");
 }
}
