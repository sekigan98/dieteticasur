using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Printing;
using System.IO;
using System.Linq;
using System.Management;
using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Runtime.InteropServices;
using System.ComponentModel;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Microsoft.Win32;

[assembly: AssemblyTitle("Dietética Sur · Ticketera")]
[assembly: AssemblyCompany("Dietética Sur")]
[assembly: AssemblyProduct("Dietética Sur · Ticketera")]
[assembly: AssemblyVersion("2.20.0.0")]
[assembly: AssemblyFileVersion("2.20.0.0")]

namespace SurTicketera {
 public sealed class Connection {
  public string id {get;set;} public string key {get;set;} public string name {get;set;} public string format {get;set;} public string printer {get;set;} public string mode {get;set;}
 }
 public sealed class Block {
  public string text {get;set;} public bool bold {get;set;} public bool center {get;set;} public bool divider {get;set;} public string qr {get;set;}
 }
 public sealed class Document { public Block[] blocks {get;set;} }
 public sealed class Job { public string id {get;set;} public string lease {get;set;} public string format {get;set;} public Document document {get;set;} }
 public sealed class PollResponse { public Job job {get;set;} }
 static class Program {
  internal const string Server="https://dieteticasur.com.ar";
  internal static readonly string Root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"DieteticaSur","Ticketera");
  internal static readonly string InstalledExe=Path.Combine(Root,"Dietetica-Sur-Ticketera.exe");
  internal static readonly string SettingsPath=Path.Combine(Root,"conexion.dat");
  internal static JavaScriptSerializer Json(){return new JavaScriptSerializer{MaxJsonLength=4*1024*1024,RecursionLimit=32};}
  internal static bool IsInstalled {get{return String.Equals(Application.ExecutablePath,InstalledExe,StringComparison.OrdinalIgnoreCase);}}
  internal static bool Valid(Connection c){return c!=null&&Regex.IsMatch(c.id??"","^[a-f0-9-]{36}$")&&Regex.IsMatch(c.key??"","^[a-f0-9]{64}$")&&(c.format=="58"||c.format=="80");}
  internal static Connection Load(){
   if(!File.Exists(SettingsPath))return null;
   try{var c=Json().Deserialize<Connection>(Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(SettingsPath),null,DataProtectionScope.CurrentUser)));return Valid(c)?c:null;}
   catch{return null;}
  }
  internal static void Save(Connection c){
   if(!Valid(c))throw new InvalidOperationException("La conexión no es válida.");
   Directory.CreateDirectory(Root);
   string tmp=SettingsPath+".tmp";
   File.WriteAllBytes(tmp,ProtectedData.Protect(Encoding.UTF8.GetBytes(Json().Serialize(c)),null,DataProtectionScope.CurrentUser));
   if(File.Exists(SettingsPath))File.Replace(tmp,SettingsPath,null);else File.Move(tmp,SettingsPath);
  }
  internal static void SetStartup(bool active){
   using(var key=Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run")){
    if(active)key.SetValue("SurTicketera","\""+InstalledExe+"\" --background");
    else key.DeleteValue("SurTicketera",false);
   }
  }
  internal static bool StartupEnabled(){
   using(var key=Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run"))return key!=null&&key.GetValue("SurTicketera")!=null;
  }
  internal static void CreateShortcut(){
   try{
    Type t=Type.GetTypeFromProgID("WScript.Shell");
    if(t==null)return;
    object shell=Activator.CreateInstance(t);
    string link=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),"Dietética Sur · Ticketera.lnk");
    object shortcut=t.InvokeMember("CreateShortcut",BindingFlags.InvokeMethod,null,shell,new object[]{link});
    Type st=shortcut.GetType();
    st.InvokeMember("TargetPath",BindingFlags.SetProperty,null,shortcut,new object[]{InstalledExe});
    st.InvokeMember("WorkingDirectory",BindingFlags.SetProperty,null,shortcut,new object[]{Root});
    st.InvokeMember("Save",BindingFlags.InvokeMethod,null,shortcut,null);
   }catch{/* Start-up and executable remain available without a shortcut. */}
  }
  internal static T Call<T>(string path,object body,string token){
   if(path!="pair"&&path!="poll"&&path!="finish")throw new InvalidOperationException("Ruta no válida.");
   var response=SecureTransport.Request("/api/receipt-station/"+path,Json().Serialize(body),token);
   int status=response.Status;
   if(status==401)throw new ConnectionException("La vinculación fue desactivada. Generá un código nuevo.",path!="pair");
   if(status==404&&path=="pair")throw new ConnectionException("El código venció o ya fue utilizado. Generá otro.",false);
   if(status==429)throw new ConnectionException("Demasiados intentos. Esperá unos minutos.",false);
   if(status==403||status==402)throw new ConnectionException("Dietética Sur no permite esta conexión. Revisá el acceso de tu comercio.",false);
   if(status!=200)throw new ConnectionException("Dietética Sur no pudo completar la conexión (HTTP "+status+"). Volvé a intentar.",false);
   return Json().Deserialize<T>(response.Body);
  }
  internal static void CheckConnection(){
   var response=SecureTransport.Request("/api/health",null,null);
   if(response.Status!=200)throw new ConnectionException("Dietética Sur responde, pero el servicio no está disponible (HTTP "+response.Status+").",false);
  }
  [STAThread] static void Main(string[] args){
   Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
   if(!IsInstalled){MessageBox.Show("Abrí el instalador completo de Dietética Sur · Ticketera descargado desde el panel.","Dietética Sur · Ticketera");return;}
   CreateShortcut();
   try{foreach(string old in Directory.GetFiles(Root,"update-*.exe"))if(Regex.IsMatch(Path.GetFileName(old),@"^update-\d+\.\d+\.\d+-[a-f0-9]{32}\.exe$"))try{File.Delete(old);}catch{}}catch{}
   bool owns;
   using(var mutex=new Mutex(true,@"Local\SurTicketera-1",out owns)){
    if(!owns){if(!args.Contains("--background"))MessageBox.Show("Dietética Sur · Ticketera ya está funcionando. Abrila desde el icono junto al reloj.","Dietética Sur · Ticketera");return;}
    using(var form=new MainWindow(args.Contains("--background")))Application.Run(form);
   }
  }
 }
 sealed class ConnectionException:Exception {
  internal readonly bool Revoked;
  internal ConnectionException(string msg,bool revoked):base(msg){Revoked=revoked;}
 }
 static class Printers {
  static readonly Regex Virtual=new Regex("PDF|XPS|OneNote|Fax|Document Writer|Virtual|Print to file|Send to",RegexOptions.IgnoreCase);
  static readonly Regex Thermal=new Regex(@"ETHEOS|IMPTRM|\bPOS(?:[-_ ]|[0-9]|$)|THERMAL|TÉRMICA|TERMICA|TICKET|RECEIPT|EPSON TM|STAR TSP|BIXOLON|XPRINTER|ZJ[- ]|RP[- ](?:58|80)|XP[- ](?:58|80)|58MM|80MM",RegexOptions.IgnoreCase);
  internal static bool Physical(string n){return !String.IsNullOrWhiteSpace(n)&&!Virtual.IsMatch(n);}
  internal static string[] List(){return PrinterSettings.InstalledPrinters.Cast<string>().Where(Physical).OrderBy(n=>n).ToArray();}
  internal static string Suggest(string[] names){
   var candidates=names.Where(x=>Thermal.IsMatch(x)).ToArray();
   return candidates.Length==1?candidates[0]:names.Length==1?names[0]:null;
  }
  static readonly Regex Generic=new Regex(@"Generic.*Text Only|Gen[eé]ric[oa].*texto",RegexOptions.IgnoreCase);
  internal static bool IsGenericName(string name){return Generic.IsMatch(name??"");}
  internal static bool RawMode(string printer,string mode){
   if(mode=="raw")return true;if(mode=="windows")return false;
   if(IsGenericName(printer))return true;
   try{using(var search=new ManagementObjectSearcher("SELECT Name,DriverName FROM Win32_Printer"))
    using(var items=search.Get())foreach(ManagementObject o in items)using(o){
     if(String.Equals(Convert.ToString(o["Name"]),printer,StringComparison.OrdinalIgnoreCase))return IsGenericName(Convert.ToString(o["DriverName"]));
    }}catch{}
   return false;
  }
  [DllImport("winspool.drv",EntryPoint="OpenPrinterW",SetLastError=true,CharSet=CharSet.Unicode)] static extern bool OpenPrinter(string name,out IntPtr printer,IntPtr defaults);
  [DllImport("winspool.drv",EntryPoint="GetPrinterW",SetLastError=true)] static extern bool GetPrinter(IntPtr printer,uint level,IntPtr data,uint size,out uint needed);
  [DllImport("winspool.drv",SetLastError=true)] static extern bool ClosePrinter(IntPtr printer);
  internal static string SpoolerIssue(uint flags){
   if((flags&0x10)!=0)return "Windows informa que falta papel.";
   if((flags&0x8)!=0)return "Windows informa un atasco de papel.";
   if((flags&0x400000)!=0)return "Windows informa que la tapa está abierta.";
   if((flags&0x80)!=0)return "La impresora está sin conexión. Revisá USB, encendido y puerto en Windows.";
   if((flags&1)!=0)return "La cola de impresión está pausada. Reanudala desde Impresoras de Windows.";
   if((flags&(0x2|0x4|0x20|0x40|0x100000|0x200000))!=0)return "Windows informa un error en la impresora. Abrí Impresoras de Windows y probá una página de prueba.";
   return null;
  }
  static string NativeStatus(string name){
   IntPtr handle;
   if(!OpenPrinter(name,out handle,IntPtr.Zero))return null;
   try{
    uint needed;IntPtr data=Marshal.AllocHGlobal(4);
    try{return GetPrinter(handle,6,data,4,out needed)?SpoolerIssue(unchecked((uint)Marshal.ReadInt32(data))):null;}
    finally{Marshal.FreeHGlobal(data);}
   }finally{ClosePrinter(handle);}
  }
  internal static string Status(string name){
   if(String.IsNullOrEmpty(name)||!List().Contains(name))return "No encontramos la impresora en Windows. Conectala y buscá de nuevo.";
   var p=new PrinterSettings{PrinterName=name};if(!p.IsValid)return "Windows no reconoce el controlador. Revisá la instalación de la impresora.";
   try{string native=NativeStatus(name);if(native!=null)return native;}catch{}
   try{
    using(var search=new ManagementObjectSearcher("SELECT Name,WorkOffline,PrinterStatus,DetectedErrorState,ExtendedPrinterStatus FROM Win32_Printer"))
    using(var items=search.Get())foreach(ManagementObject o in items)using(o){
     if(!String.Equals(Convert.ToString(o["Name"]),name,StringComparison.OrdinalIgnoreCase))continue;
     int state=Convert.ToInt32(o["DetectedErrorState"]),ps=Convert.ToInt32(o["PrinterStatus"]),ext=Convert.ToInt32(o["ExtendedPrinterStatus"]);
     if(state==4)return "Windows informa que falta papel.";
     if(state==8)return "Windows informa un atasco de papel.";
     if(state==7)return "Windows informa que la tapa está abierta.";
     if(Convert.ToBoolean(o["WorkOffline"])||ps==7||ext==7||state==9)return "La impresora está sin conexión. Revisá USB, encendido y puerto en Windows.";
     if(ps==6||ext==6||ext==8||ext==9||ext==11||state==6||state==10||state==11)return "Windows informa un error en la impresora. Abrí Impresoras de Windows y probá una página de prueba.";
    }
   }catch{/* Some drivers do not expose WMI status. */}
   return null;
  }
  internal static bool Available(string name){return Status(name)==null;}

 }
 static class Ticket {
  static float Height(Graphics g,Block b,Font f,float w){
   if(b.divider)return .10f;if(!String.IsNullOrEmpty(b.qr))return 1.34f;
   return Math.Max(.13f,g.MeasureString(b.text??"",f,new SizeF(w,100)).Height)+.025f;
  }
  internal static void Send(string printer,Block[] blocks,int width,string mode=null){
   if(blocks==null||blocks.Length==0||blocks.Length>2500)throw new InvalidOperationException("El ticket no es válido.");
   if(Printers.RawMode(printer,mode)){RawTicket.Send(printer,blocks,width);return;}
   using(var doc=new PrintDocument())using(var normal=new Font("Arial",8))using(var bold=new Font("Arial",9,FontStyle.Bold))using(var format=new StringFormat())using(var rule=new Pen(Color.Black,.008f)){
    doc.PrinterSettings.PrinterName=printer;
    if(!doc.PrinterSettings.IsValid)throw new InvalidOperationException("La impresora no está disponible.");
    doc.PrintController=new StandardPrintController();doc.DocumentName="Dietética Sur - Ticket";
    float w=(width==58?48:72)/25.4f,height=.3f;
    using(var measurement=doc.PrinterSettings.CreateMeasurementGraphics()){
     measurement.PageUnit=GraphicsUnit.Inch;
     foreach(var b in blocks){if(b==null)throw new InvalidOperationException("Ticket inválido.");height+=Height(measurement,b,b.bold?bold:normal,w);}
    }
    // Use a roll-width paper size; paginate long documents rather than clipping.
    int paperHeight=(int)Math.Ceiling(Math.Min(11.8f,Math.Max(2f,height))*100);
    doc.DefaultPageSettings.PaperSize=new PaperSize("Ticket Dietética Sur",(int)Math.Round(width/25.4*100),paperHeight);
    doc.DefaultPageSettings.Margins=new Margins(0,0,0,0);
    int index=0;
    doc.PrintPage+=(sender,e)=>{
     e.Graphics.PageUnit=GraphicsUnit.Inch;
     float printable=e.PageSettings.PrintableArea.Width/100f;
     float usable=Math.Min(w,printable-.08f);
     if(usable<1.2f)throw new InvalidOperationException("Revisá el tamaño del papel en Windows.");
     float x=Math.Max(.04f,(printable-usable)/2),y=.06f,bottom=Math.Min(e.PageSettings.PrintableArea.Height/100f,paperHeight/100f)-.06f;
     while(index<blocks.Length){
      var b=blocks[index];var font=b.bold?bold:normal;float h=Height(e.Graphics,b,font,usable);
      if(y+h>bottom){if(y<=.061f)throw new InvalidOperationException("Contenido demasiado alto para el papel.");e.HasMorePages=true;return;}
      if(b.divider)e.Graphics.DrawLine(rule,x,y+.04f,x+usable,y+.04f);
      else if(!String.IsNullOrEmpty(b.qr)){
       if(!b.qr.StartsWith("data:image/png;base64,")||b.qr.Length>300000)throw new InvalidOperationException("QR inválido.");
       using(var stream=new MemoryStream(Convert.FromBase64String(b.qr.Substring(22))))using(var image=Image.FromStream(stream)){
        e.Graphics.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.NearestNeighbor;
        float qr=Math.Min(1.22f,usable);e.Graphics.DrawImage(image,x+(usable-qr)/2,y,qr,qr);
       }
      }else{
       format.Alignment=b.center?StringAlignment.Center:StringAlignment.Near;
       e.Graphics.DrawString(b.text??"",font,Brushes.Black,new RectangleF(x,y,usable,h),format);
      }
      y+=h;index++;
     }
     e.HasMorePages=false;
    };
    doc.Print();
   }
  }
  internal static Block[] Test(int width){return new[]{new Block{text="DELTHA TICKETERA",center=true,bold=true},new Block{text="Prueba de impresión "+width+" mm",center=true},new Block{divider=true},new Block{text="Si podés leer esto, revisá el ancho y la salida del papel."},new Block{text="SIN VALIDEZ FISCAL",center=true,bold=true}};}
 }
 sealed class MainWindow:Form {
  readonly Color accent=Color.FromArgb(130,45,46),ink=Color.FromArgb(36,44,52),muted=Color.FromArgb(95,110,124);
  readonly ComboBox combo=new ComboBox(),paper=new ComboBox(),printMode=new ComboBox();
  readonly TextBox code=new TextBox();
  readonly Label status=new Label(),description=new Label(),pairLabel=new Label(),printerStatus=new Label();
  readonly Button link=new Button(),test=new Button(),search=new Button(),openPrinters=new Button(),disconnect=new Button(),networkTest=new Button();
  readonly CheckBox startup=new CheckBox();
  readonly System.Windows.Forms.Timer timer=new System.Windows.Forms.Timer();
  readonly NotifyIcon tray=new NotifyIcon();
  readonly object gate=new object();
  Connection connection;bool busy,allowExit,loadingPrinters; int refreshTick; DateTime nextUpdate=DateTime.UtcNow.AddMinutes(1);
  public MainWindow(bool background){
   connection=Program.Load();
   Text="Dietética Sur · Ticketera · 2.20.0";Font=new Font("Segoe UI",10);ForeColor=ink;BackColor=Color.White;
   StartPosition=FormStartPosition.CenterScreen;ClientSize=new Size(565,705);MinimumSize=new Size(460,580);Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath)??SystemIcons.Application;AutoScaleMode=AutoScaleMode.Dpi;
   BuildPage();
   if(background&&connection!=null){Shown+=(s,e)=>{Hide();};}
   Shown+=(s,e)=>RefreshPrinters();
   timer.Interval=3500;timer.Tick+=(s,e)=>{if(busy)return;if(DateTime.UtcNow>=nextUpdate){CheckUpdate();return;}if(String.IsNullOrEmpty(Selected)&&++refreshTick>=3){refreshTick=0;RefreshPrinters();}else Poll();};timer.Start();
  }
  Button Action(Button b,string label,bool primary){b.Text=label;b.FlatStyle=FlatStyle.Flat;b.BackColor=primary?accent:Color.White;b.ForeColor=primary?Color.White:ink;b.Font=new Font("Segoe UI",10,FontStyle.Bold);b.Height=40;b.AutoSize=true;b.MinimumSize=new Size(112,38);return b;}
  Label Caption(string text){return new Label{Text=text,AutoSize=true,ForeColor=muted,Margin=new Padding(0,4,0,5)};}
  void BuildPage(){
   var box=new FlowLayoutPanel{Dock=DockStyle.Fill,AutoScroll=true,FlowDirection=FlowDirection.TopDown,WrapContents=false,Padding=new Padding(24,18,24,18)};
   var title=new Label{Text="Dietética Sur · Ticketera",Font=new Font("Segoe UI",22,FontStyle.Bold),ForeColor=accent,AutoSize=true,Margin=new Padding(0,0,0,3)};box.Controls.Add(title);
   description.Text="Elegí tu ticketera y vinculala con Dietética Sur.";description.ForeColor=muted;description.AutoSize=false;description.Size=new Size(465,44);box.Controls.Add(description);
   status.AutoSize=false;status.Size=new Size(465,88);status.Padding=new Padding(9,6,9,6);status.BackColor=Color.FromArgb(240,242,244);status.Text="Buscando impresoras…";box.Controls.Add(status);
   box.Controls.Add(Action(networkTest,"Probar conexión con Dietética Sur",false));
   box.Controls.Add(Caption("Impresora de Windows"));
   combo.DropDownStyle=ComboBoxStyle.DropDownList;combo.Width=465;combo.Height=34;box.Controls.Add(combo);
   var tools=new FlowLayoutPanel{AutoSize=true,WrapContents=false,Margin=new Padding(0,0,0,0)};
   tools.Controls.Add(Action(search,"Buscar de nuevo",false));tools.Controls.Add(Action(openPrinters,"Impresoras de Windows",false));box.Controls.Add(tools);
   var hint=new Label{Text="Si no aparece, conectala, encendela e instalá su controlador en Windows.",ForeColor=muted,AutoSize=false,Width=465,Height=39};box.Controls.Add(hint);
   printerStatus.AutoSize=false;printerStatus.Size=new Size(465,65);printerStatus.Padding=new Padding(8,4,8,4);printerStatus.BackColor=Color.FromArgb(244,245,246);printerStatus.Text="La prueba de impresión no necesita Internet ni vinculación.";box.Controls.Add(printerStatus);
   box.Controls.Add(Caption("Ancho del rollo"));
   paper.DropDownStyle=ComboBoxStyle.DropDownList;paper.Items.AddRange(new object[]{"58 mm","80 mm"});paper.SelectedIndex=0;paper.Width=465;box.Controls.Add(paper);
   box.Controls.Add(Caption("Modo de impresión"));
   printMode.DropDownStyle=ComboBoxStyle.DropDownList;printMode.Items.AddRange(new object[]{"Automático (recomendado)","Windows normal","Térmica ESC/POS"});printMode.SelectedIndex=0;printMode.Width=465;box.Controls.Add(printMode);
   pairLabel.Text="Código de vinculación (desde el panel de Dietética Sur)";pairLabel.ForeColor=muted;pairLabel.AutoSize=true;pairLabel.Margin=new Padding(0,8,0,2);box.Controls.Add(pairLabel);
   code.Width=465;code.CharacterCasing=CharacterCasing.Upper;code.MaxLength=32;code.Font=new Font("Consolas",15);box.Controls.Add(code);
   var actions=new FlowLayoutPanel{AutoSize=true,WrapContents=false,Margin=new Padding(0,4,0,4)};
   actions.Controls.Add(Action(link,"Vincular ticketera",true));actions.Controls.Add(Action(test,"Prueba de impresión local",false));box.Controls.Add(actions);
   startup.Text="Iniciar automáticamente con Windows";startup.AutoSize=true;startup.Checked=Program.StartupEnabled();box.Controls.Add(startup);
   disconnect.Text="Desvincular esta PC";disconnect.AutoSize=true;disconnect.FlatStyle=FlatStyle.Flat;disconnect.FlatAppearance.BorderSize=0;disconnect.ForeColor=accent;box.Controls.Add(disconnect);
   Controls.Add(box);
   voidlessResize(box);
   box.Resize+=(s,e)=>voidlessResize(box);
   combo.SelectedIndexChanged+=(s,e)=>{if(!loadingPrinters)UpdateButtons();};
   printMode.SelectedIndexChanged+=(s,e)=>UpdateButtons();
   networkTest.Click+=(s,e)=>{SetStatus("Comprobando Internet y conexión segura…",false);Work(()=>Program.CheckConnection(),error=>SetStatus(error==null?"Conexión segura con Dietética Sur: correcta.":error is ConnectionException?error.Message:"No se pudo comprobar la conexión.",error==null));};
   code.TextChanged+=(s,e)=>UpdateButtons();
   search.Click+=(s,e)=>RefreshPrinters();
   openPrinters.Click+=(s,e)=>{try{Process.Start(new ProcessStartInfo("control.exe","printers"){UseShellExecute=true});}catch{SetStatus("Abrí Impresoras y escáneres desde Windows.",false);}};
   startup.CheckedChanged+=(s,e)=>{try{Program.SetStartup(startup.Checked);}catch{SetStatus("No se pudo cambiar el inicio automático.",false);}};
   test.Click+=(s,e)=>LocalTest();
   link.Click+=(s,e)=>{if(connection==null)Pair();else ChangePrinter();};
   disconnect.Click+=(s,e)=>{if(busy)return;if(MessageBox.Show("¿Desvincular esta PC? También podés desactivar la conexión desde el panel de Dietética Sur.","Dietética Sur · Ticketera",MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes)return;try{File.Delete(Program.SettingsPath);connection=null;code.Clear();UpdateButtons();SetStatus("Ingresá un código nuevo desde el panel.",false);}catch{SetStatus("No pudimos borrar la conexión.",false);}};
   tray.Icon=Icon;tray.Text="Dietética Sur · Ticketera";tray.Visible=true;tray.DoubleClick+=(s,e)=>ShowWindow();
   var menu=new ContextMenuStrip();menu.Items.Add("Abrir Dietética Sur · Ticketera",null,(s,e)=>ShowWindow());menu.Items.Add("Buscar actualizaciones",null,(s,e)=>{if(!busy)CheckUpdate(true);});menu.Items.Add("Salir",null,(s,e)=>{if(busy){ShowWindow();SetStatus("Esperá a que termine la operación en curso.",false);return;}allowExit=true;Close();});tray.ContextMenuStrip=menu;
   Resize+=(s,e)=>{if(WindowState==FormWindowState.Minimized&&connection!=null)Hide();};
   FormClosing+=(s,e)=>{if(!allowExit&&e.CloseReason==CloseReason.UserClosing){e.Cancel=true;Hide();tray.BalloonTipTitle="Dietética Sur · Ticketera";tray.BalloonTipText="Sigue funcionando junto al reloj de Windows.";tray.ShowBalloonTip(1500);}else{timer.Stop();tray.Visible=false;}};
   FormClosed+=(s,e)=>{timer.Dispose();tray.Dispose();};
   if(connection!=null){printMode.SelectedIndex=connection.mode=="raw"?2:connection.mode=="windows"?1:0;paper.SelectedIndex=connection.format=="80"?1:0;SetStatus("Iniciando la conexión…",false);}
   UpdateButtons();
  }
  void voidlessResize(FlowLayoutPanel box){
   int width=Math.Max(180,box.ClientSize.Width-65);
   status.Width=description.Width=combo.Width=paper.Width=printMode.Width=code.Width=width;
   foreach(Control item in box.Controls)if(item is Label&&!item.AutoSize)item.Width=width;
  }
  void ShowWindow(){Show();WindowState=FormWindowState.Normal;Activate();}
  string Selected {get{return combo.SelectedItem as string;}}
  string Mode {get{return printMode.SelectedIndex==2?"raw":printMode.SelectedIndex==1?"windows":"auto";}}
  int WidthMm {get{return connection!=null?Int32.Parse(connection.format):paper.SelectedIndex==1?80:58;}}
  void SetStatus(string text,bool success){
   if(IsDisposed)return;status.Text=text;status.ForeColor=success?Color.FromArgb(25,105,72):ink;status.BackColor=success?Color.FromArgb(232,246,237):Color.FromArgb(240,242,244);
   string trayText="Dietética Sur · Ticketera · "+(success?"Conectada":"Revisar conexión");if(tray.Visible)tray.Text=trayText;
  }
  void UpdateButtons(){
   bool linked=connection!=null;
   description.Text=linked?"Vinculada con "+connection.name+" · "+connection.format+" mm":"Elegí tu ticketera y vinculala con Dietética Sur.";
   pairLabel.Visible=code.Visible=!linked;paper.Enabled=!linked&&!busy;
   link.Text=linked?"Guardar impresora":"Vincular ticketera";
   link.Enabled=!busy&&!String.IsNullOrEmpty(Selected)&&(linked?(Selected!=connection.printer||Mode!=(connection.mode??"auto")):Regex.IsMatch(code.Text.Replace("-","").Replace(" ",""),"^[A-F0-9]{16}$"));
   test.Enabled=!busy&&!String.IsNullOrEmpty(Selected);
   networkTest.Enabled=!busy;printMode.Enabled=!busy;search.Enabled=!busy;combo.Enabled=!busy;code.Enabled=!busy;disconnect.Visible=linked;disconnect.Enabled=!busy;
  }
  void Work(Action operation,Action<Exception> done){
   lock(gate){if(busy)return;busy=true;}UpdateButtons();
   ThreadPool.QueueUserWorkItem(_=>{Exception failure=null;try{operation();}catch(Exception ex){failure=ex;}
    if(IsDisposed)return;
    try{BeginInvoke(new Action(()=>{lock(gate){busy=false;}if(IsDisposed)return;done(failure);if(!IsDisposed)UpdateButtons();}));}catch(InvalidOperationException){}
   });
  }
  void RefreshPrinters(){
   string prior=Selected;string[] names=null;SetStatus("Buscando impresoras…",false);
   Work(()=>{names=Printers.List();},error=>{
    if(error!=null){SetStatus("No pudimos leer las impresoras de Windows.",false);return;}
    loadingPrinters=true;combo.Items.Clear();combo.Items.AddRange(names.Cast<object>().ToArray());
    string preferred=connection!=null?connection.printer:prior;
    if(preferred!=null&&names.Contains(preferred))combo.SelectedItem=preferred;
    else if(connection==null){var suggestion=Printers.Suggest(names);if(suggestion!=null)combo.SelectedItem=suggestion;}
    loadingPrinters=false;
    if(names.Length==0)SetStatus("No encontramos impresoras. Revisá la conexión y el controlador.",false);
    else if(connection!=null&&String.IsNullOrEmpty(Selected))SetStatus("Tu impresora anterior no aparece. Elegí otra y guardala.",false);
    else if(connection!=null)SetStatus("Impresora encontrada. Conectando con Dietética Sur…",false);
    else if(Selected!=null)SetStatus("Impresora detectada: "+Selected+". Probá la impresión local antes de vincular.",false);
    else SetStatus("Encontramos "+names.Length+" impresoras. Elegí la ticketera.",false);
   });
  }
  void Pair(){
   string printer=Selected,mode=Mode,clean=code.Text.Replace("-","").Replace(" ","").ToUpperInvariant();
   Connection result=null;SetStatus("Vinculando con Dietética Sur…",false);
   Work(()=>{
    if(!Printers.List().Contains(printer))throw new InvalidOperationException("La impresora no está instalada en Windows.");
    result=Program.Call<Connection>("pair",new{code=clean},null);
    if(!Program.Valid(result))throw new InvalidOperationException("Dietética Sur devolvió una conexión inválida.");
    result.printer=printer;result.mode=mode;Program.Save(result);
   },error=>{
    if(error!=null){SetStatus(error is ConnectionException||error is InvalidOperationException?error.Message:"No pudimos guardar la conexión. Generá un código nuevo.",false);return;}
    connection=result;paper.SelectedIndex=connection.format=="80"?1:0;code.Clear();SetStatus("Vinculada. Verificando conexión e impresora…",false);Poll();
   });
  }
  void ChangePrinter(){
   string printer=Selected;if(connection==null||printer==null)return;
   var next=new Connection{id=connection.id,key=connection.key,name=connection.name,format=connection.format,printer=printer,mode=Mode};
   Work(()=>{if(!Printers.List().Contains(printer))throw new InvalidOperationException();Program.Save(next);},error=>{if(error!=null)SetStatus("No se pudo guardar la impresora. Revisá Windows.",false);else{connection=next;SetStatus("Impresora guardada.",true);Poll();}});
  }
  void LocalTest(){
   string printer=Selected,mode=Mode;int width=WidthMm;printerStatus.Text="Enviando prueba local a Windows…";
   Work(()=>{string issue=Printers.Status(printer);if(issue!=null)throw new InvalidOperationException(issue);Ticket.Send(printer,Ticket.Test(width),width,mode);},error=>{
    printerStatus.Text=error==null?"Prueba enviada a Windows. Confirmá que salió el papel.":error is InvalidOperationException?error.Message:"Windows rechazó la impresión. Revisá el controlador, la cola y el puerto USB.";
    printerStatus.ForeColor=error==null?Color.FromArgb(25,105,72):accent;
   });
  }
  void CheckUpdate(bool manual=false){
   if(busy)return;
   nextUpdate=DateTime.UtcNow.AddMinutes(60);
   string path=null;
   if(manual)SetStatus("Buscando actualizaciones…",false);
   Work(()=>{path=TicketeraUpdate.Check();},error=>{
    if(error!=null){if(manual)SetStatus("No pudimos comprobar la actualización. Dietética Sur sigue funcionando.",false);return;}
    if(path==null){if(manual)SetStatus("No hay actualizaciones disponibles.",true);return;}
    try{TicketeraUpdate.Run(path);allowExit=true;Close();}
    catch{try{File.Delete(path);}catch{}SetStatus("No pudimos instalar la actualización. Dietética Sur sigue funcionando.",false);}
   });
  }
  void Poll(){
   if(busy||connection==null)return;
   var c=connection;string outcome="Conectada a Dietética Sur · "+c.printer,printerIssue=null;
   Work(()=>{
    printerIssue=Printers.Status(c.printer);if(printerIssue!=null){Program.CheckConnection();outcome="Conexión con Dietética Sur correcta. Esperando que Windows habilite la impresora.";return;}
    var response=Program.Call<PollResponse>("poll",new{},c.key);var job=response==null?null:response.job;
    if(job==null)return;
    if(!Regex.IsMatch(job.id??"","^[a-f0-9-]{36}$")||!Regex.IsMatch(job.lease??"","^[a-f0-9]{48}$")||job.format!=c.format)throw new InvalidOperationException("Dietética Sur recibió un trabajo de impresión no válido.");
    string result="uncertain";
    try{
     // Preserve the old companion's duplicate protection across upgrades.
     using(var marker=new FileStream(Path.Combine(Program.Root,job.id+".txt"),FileMode.CreateNew,FileAccess.Write,FileShare.None)){}
     Ticket.Send(c.printer,job.document.blocks,Int32.Parse(c.format),c.mode);result="spooled";
     outcome="Ticket enviado a Windows. Revisá el papel.";
    }catch{outcome="No se confirmó la impresión. Revisá el papel antes de repetir.";}
    try{Program.Call<Dictionary<string,object>>("finish",new{id=job.id,lease=job.lease,status=result},c.key);}
    catch{outcome="No se confirmó la recepción. No se repetirá automáticamente.";}
   },error=>{
    if(printerIssue!=null){printerStatus.Text=printerIssue;printerStatus.ForeColor=accent;}
    if(error==null){SetStatus(outcome,printerIssue==null&&!outcome.StartsWith("No se"));return;}
    var revoked=error as ConnectionException;if(revoked!=null&&revoked.Revoked){try{File.Delete(Program.SettingsPath);}catch{}connection=null;ShowWindow();}
    SetStatus(error is ConnectionException||error is InvalidOperationException?error.Message:"No se pudo comunicar con la impresora. Reintentando…",false);
   });
  }
 }
}
