using System;
using System.ComponentModel;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.IO;
using System.Runtime.InteropServices;
namespace SurTicketera {
 // Only explicit ESC/POS mode or a Generic/Text Only queue uses raw raster data.
 // The Windows spooler still manages the selected USB/network printer.
 static class RawTicket {
  [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]
  struct DocInfo {public string name,output,type;}
  [DllImport("winspool.drv",EntryPoint="OpenPrinterW",SetLastError=true,CharSet=CharSet.Unicode)] static extern bool OpenPrinter(string name,out IntPtr printer,IntPtr defaults);
  [DllImport("winspool.drv",EntryPoint="StartDocPrinterW",SetLastError=true,CharSet=CharSet.Unicode)] static extern uint StartDocPrinter(IntPtr printer,uint level,ref DocInfo info);
  [DllImport("winspool.drv",SetLastError=true)] static extern bool StartPagePrinter(IntPtr printer);
  [DllImport("winspool.drv",SetLastError=true)] static extern bool WritePrinter(IntPtr printer,byte[] bytes,int count,out int written);
  [DllImport("winspool.drv",SetLastError=true)] static extern bool EndPagePrinter(IntPtr printer);
  [DllImport("winspool.drv",SetLastError=true)] static extern bool EndDocPrinter(IntPtr printer);
  [DllImport("winspool.drv",SetLastError=true)] static extern bool AbortPrinter(IntPtr printer);
  [DllImport("winspool.drv",SetLastError=true)] static extern bool ClosePrinter(IntPtr printer);
  internal static byte[] StripeHeader(int bytesWide,int rows){
   if(bytesWide<1||bytesWide>72||rows<1||rows>128)throw new ArgumentException("Raster inválido.");
   return new byte[]{0x1d,0x76,0x30,0,(byte)(bytesWide&255),(byte)(bytesWide>>8),(byte)(rows&255),(byte)(rows>>8)};
  }
  static void Write(Stream stream,byte[] bytes){stream.Write(bytes,0,bytes.Length);}
  static void Raster(Stream stream,Bitmap image){
   int width=image.Width,bytesWide=(width+7)/8;
   for(int y=0;y<image.Height;y+=128){
    int rows=Math.Min(128,image.Height-y);
    byte[] stripe=new byte[bytesWide*rows];
    for(int row=0;row<rows;row++)for(int x=0;x<width;x++){
     Color c=image.GetPixel(x,y+row);
     if(c.A>=128&&c.R+c.G+c.B<384)stripe[row*bytesWide+x/8]|=(byte)(128>>(x%8));
    }
    Write(stream,StripeHeader(bytesWide,rows));Write(stream,stripe);
   }
  }
  internal static byte[] Render(Block[] blocks,int width){
   int dots=width==58?384:576;
   using(var stream=new MemoryStream())using(var probe=new Bitmap(dots,16))
   using(var measure=Graphics.FromImage(probe))using(var normal=new Font("Arial",19,FontStyle.Regular,GraphicsUnit.Pixel))
   using(var bold=new Font("Arial",22,FontStyle.Bold,GraphicsUnit.Pixel)){
    Write(stream,new byte[]{0x1b,0x40});
    measure.PageUnit=GraphicsUnit.Pixel;
    foreach(var b in blocks){
     if(b==null||(b.text??"").Length>10000)throw new InvalidOperationException("Ticket inválido.");
     var font=b.bold?bold:normal;
     int h=b.divider?12:!String.IsNullOrEmpty(b.qr)?248:Math.Max(26,(int)Math.Ceiling(measure.MeasureString(b.text??"",font,dots-20).Height)+8);
     if(h>4096||stream.Length>16*1024*1024)throw new InvalidOperationException("Ticket demasiado largo.");
     using(var bmp=new Bitmap(dots,h))using(var g=Graphics.FromImage(bmp)){
      g.PageUnit=GraphicsUnit.Pixel;g.Clear(Color.White);g.TextRenderingHint=TextRenderingHint.SingleBitPerPixelGridFit;
      if(b.divider)g.DrawLine(Pens.Black,8,5,dots-9,5);
      else if(!String.IsNullOrEmpty(b.qr)){
       if(!b.qr.StartsWith("data:image/png;base64,")||b.qr.Length>300000)throw new InvalidOperationException("QR inválido.");
       using(var data=new MemoryStream(Convert.FromBase64String(b.qr.Substring(22))))using(var image=Image.FromStream(data)){
        if(image.Width<1||image.Height<1||image.Width>2048||image.Height>2048)throw new InvalidOperationException("QR inválido.");
        // Integer scaling keeps QR modules sharp, without anti-aliasing.
        int size=Math.Min(240,dots-24);
        if(image.Width<=size)size=image.Width*Math.Max(1,size/image.Width);
        g.InterpolationMode=InterpolationMode.NearestNeighbor;g.PixelOffsetMode=PixelOffsetMode.Half;
        g.DrawImage(image,new Rectangle((dots-size)/2,4,size,size));
       }
      }else using(var format=new StringFormat()){
       format.Alignment=b.center?StringAlignment.Center:StringAlignment.Near;
       g.DrawString(b.text??"",font,Brushes.Black,new RectangleF(10,2,dots-20,h-2),format);
      }
      Raster(stream,bmp);
     }
    }
    Write(stream,new byte[]{0x0a,0x0a,0x0a});
    return stream.ToArray();
   }
  }
  internal static void Send(string printer,Block[] blocks,int width){
   byte[] data=Render(blocks,width);
   IntPtr handle;
   if(!OpenPrinter(printer,out handle,IntPtr.Zero))throw new Win32Exception(Marshal.GetLastWin32Error());
   bool started=false;
   try{
    var doc=new DocInfo{name="Dietética Sur - Ticket térmico",type="RAW"};
    if(StartDocPrinter(handle,1,ref doc)==0)throw new Win32Exception(Marshal.GetLastWin32Error());
    started=true;
    if(!StartPagePrinter(handle))throw new Win32Exception(Marshal.GetLastWin32Error());
    int written;
    if(!WritePrinter(handle,data,data.Length,out written)||written!=data.Length)throw new Win32Exception(Marshal.GetLastWin32Error());
    if(!EndPagePrinter(handle)||!EndDocPrinter(handle))throw new Win32Exception(Marshal.GetLastWin32Error());
    started=false;
   }finally{if(started)AbortPrinter(handle);ClosePrinter(handle);}
  }
 }
}
