using System;
using SurTicketera;

static class Checks {
 static void Assert(bool ok,string reason){if(!ok)throw new Exception(reason);}
 static void Main(){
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
  Assert(SecureTransport.Parse("{\"ok\":true}\n200").Status==200,"HTTPS status parsing");
  Assert(SecureTransport.Parse("not found\n404").Body=="not found","HTTP error payload");
  Assert(SecureTransport.Quote("a\nb\"c")=="\"a\\nb\\\"c\"","stdin config escaping");
  Assert(RawTicket.StripeHeader(48,128)[4]==48,"58 mm raster width");
  Assert(RawTicket.StripeHeader(72,128)[4]==72,"80 mm raster width");
  Assert(!TicketeraUpdate.IsNew(new ReleaseInfo{version="2.19.9",sha256=new string('a',64),bytes=10}),"no downgrade");
  Assert(TicketeraUpdate.IsNew(new ReleaseInfo{version="2.20.1",sha256=new string('a',64),bytes=10}),"new release");
  Assert(!TicketeraUpdate.IsNew(new ReleaseInfo{version="2.20.1",sha256="wrong",bytes=10}),"invalid hash rejected");
  Assert(!TicketeraUpdate.IsNew(new ReleaseInfo{version="2.20.1",sha256=new string('a',64),bytes=100L*1024*1024}),"oversized update rejected");
  Console.WriteLine("28 checks passed.");
 }
}
