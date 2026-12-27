#!/usr/bin/env python3
"""Compile the managed Windows app and package its MSI with Mono + msitools.

The Windows/WiX 4 definition remains the source of truth. wixl's missing
RemoveFile, non-advertised shortcut and file-version fields are applied as MSI
tables and then checked. This builds a Windows installer; it does not run Windows.
"""
import argparse
import copy
import csv
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import uuid
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
NS = 'http://schemas.microsoft.com/wix/2006/wi'
ET.register_namespace('', NS)


def tag(name):
    return '{' + NS + '}' + name


def tool(name):
    value = os.environ.get('SUR_BUILD_' + name.upper(), name)
    found = shutil.which(value)
    if not found:
        raise RuntimeError('Falta herramienta de compilación: ' + name)
    return found


def require(condition, reason):
    if not condition:
        raise RuntimeError('Verificación MSI: ' + reason)


def run(args, **kwargs):
    result = subprocess.run([str(arg) for arg in args], cwd=ROOT, check=True,
                            text=True, capture_output=True, **kwargs)
    if result.stderr:
        print(result.stderr.strip())
    return result.stdout


def table(msi, name):
    # MSI IDT is literal tab-delimited text. Quotes are data (startup command),
    # rather than CSV quoting characters.
    rows = [row.split('\t') for row in run([tool('msiinfo'), 'export', msi, name]).splitlines()]
    return [dict(zip(rows[0], row)) for row in rows[3:]]


def write_table(path, columns, types, name, primary, rows):
    with path.open('w', encoding='utf-8', newline='') as handle:
        writer = csv.writer(handle, delimiter='\t', lineterminator='\r\n')
        writer.writerows([columns, types, [name, *primary], *rows])


def convert_definition(package, destination):
    if package.get('Scope') != 'perUser':
        raise RuntimeError('La ticketera debe instalarse por usuario.')
    wix = ET.Element(tag('Wix'))
    product = ET.SubElement(wix, tag('Product'), {'Id': '*', 'Codepage': '1252',
        **{key: package.get(key) for key in ['Name', 'Manufacturer', 'Version', 'Language', 'UpgradeCode']}})
    ET.SubElement(product, tag('Package'), {'InstallerVersion': package.get('InstallerVersion'),
        'InstallScope': 'perUser', 'Compressed': 'yes', 'SummaryCodepage': '1252',
        'Languages': package.get('Language')})
    ET.SubElement(product, tag('Media'), {'Id': '1', 'Cabinet': 'sur-ticketera.cab', 'EmbedCab': 'yes'})
    directories = ET.SubElement(product, tag('Directory'), {'Id': 'TARGETDIR', 'Name': 'SourceDir'})
    removals, shortcuts, secure = [], [], []

    def clone(original):
        result = copy.deepcopy(original)
        for item in result.iter():
            name = item.tag.rsplit('}', 1)[-1]
            item.tag = tag(name)
            for key in ['Source', 'SourceFile']:
                if key in item.attrib:
                    item.set(key, item.get(key).replace('\\', '/'))
        for component in result.iter(tag('Component')):
            directory = next(parent.get('Id') for parent in result.iter(tag('Directory')) if component in list(parent))
            for child in list(component):
                name = child.tag.rsplit('}', 1)[-1]
                if name in ['RemoveFile', 'RemoveFolder']:
                    mode = {'install': '1', 'uninstall': '2', 'both': '3'}[child.get('On')]
                    filename = child.get('Name', '')
                    if filename and (filename not in ['sur-https.exe', 'sur-ca.pem', 'LICENSE-curl.txt', 'LICENSE-LibreSSL.txt'] or mode != '1'):
                        raise RuntimeError('Regla de retiro inesperada: ' + filename)
                    removals.append([child.get('Id'), component.get('Id'), filename,
                                     child.get('Directory', directory), mode])
                    component.remove(child)
            for file in component.findall(tag('File')):
                for shortcut in file.findall(tag('Shortcut')):
                    if shortcut.get('Advertise') != 'no':
                        raise RuntimeError('Se requiere acceso directo normal.')
                    shortcuts.append((shortcut.get('Id'), '[#' + file.get('Id') + ']'))
        return result

    allowed = {'MajorUpgrade', 'Icon', 'Property', 'Feature', 'StandardDirectory', 'SetProperty', 'Launch', 'MediaTemplate'}
    for original in package:
        name = original.tag.rsplit('}', 1)[-1]
        if name not in allowed:
            raise RuntimeError('Definición MSI no soportada: ' + name)
        if name == 'MediaTemplate':
            continue
        if name == 'Launch':
            row = ET.SubElement(product, tag('Condition'), {'Message': original.get('Message')})
            row.text = original.get('Condition')
        elif name == 'SetProperty':
            if original.get('Sequence') != 'both':
                raise RuntimeError('Secuencia MSI no soportada.')
            action = 'Sur_Set_' + original.get('Id')
            ET.SubElement(product, tag('CustomAction'), {'Id': action, 'Property': original.get('Id'), 'Value': original.get('Value')})
            for sequence in ['InstallUISequence', 'InstallExecuteSequence']:
                row = ET.SubElement(ET.SubElement(product, tag(sequence)), tag('Custom'),
                                    {'Action': action, 'After': original.get('After')})
                row.text = original.get('Condition')
        elif name == 'StandardDirectory':
            item = clone(original)
            item.tag = tag('Directory')
            directories.append(item)
        else:
            if name == 'Property' and original.get('Secure') == 'yes':
                secure.append(original.get('Id'))
            item = clone(original)
            item.attrib.pop('Secure', None)  # Applied to SecureCustomProperties below.
            product.append(item)
    ET.indent(wix)
    ET.ElementTree(wix).write(destination, encoding='utf-8', xml_declaration=True)
    return removals, shortcuts, secure


def inspect(msi, binary, version, removals, shortcuts):
    properties = {row['Property']: row['Value'] for row in table(msi, 'Property')}
    require(properties['ProductVersion'] == version, 'versión')
    require(properties['ProductName'] == 'Dietética Sur · Ticketera', 'producto')
    require(properties['Manufacturer'] == 'Dietética Sur', 'fabricante')
    require(properties.get('ALLUSERS', '') == '', 'instalación por usuario')
    require(properties['UpgradeCode'] == '{89E187A0-D093-41C0-A6D9-DA24025AD23B}', 'identidad de actualización')
    require('LEGACYRUN' in properties['SecureCustomProperties'].split(';'), 'preferencia de inicio')
    files = table(msi, 'File')
    require(len(files) == 1 and files[0]['FileName'].split('|')[-1] == binary.name, 'ejecutable único')
    require(files[0]['Version'] == version + '.0', 'versión de archivo de Windows')
    require(int(files[0]['FileSize']) == binary.stat().st_size, 'tamaño de archivo')
    columns = ['FileKey', 'Component_', 'FileName', 'DirProperty', 'InstallMode']
    actual_removals = [[row[key] for key in columns] for row in table(msi, 'RemoveFile')]
    require(sorted(actual_removals) == sorted(removals), 'retiro de archivos anteriores')
    require(all(row[2] not in ['conexion.dat', '*', '*.txt'] for row in removals), 'conservar datos privados')
    actions = table(msi, 'CustomAction')
    require(len(actions) == 1 and actions[0]['Type'] == '51', 'acción de inicio')
    require(actions[0]['Target'] == '"[#TicketeraExe]" --background', 'comando de inicio')
    for sequence in ['InstallUISequence', 'InstallExecuteSequence']:
        rows = {row['Action']: row for row in table(msi, sequence)}
        require(rows[actions[0]['Action']]['Condition'] == 'LEGACYRUN', 'conservar inicio desactivado')
        require(int(rows[actions[0]['Action']]['Sequence']) > int(rows['CostFinalize']['Sequence']), 'orden de acciones')
    rows = {row['Shortcut']: row for row in table(msi, 'Shortcut')}
    for identifier, target in shortcuts:
        require(rows[identifier]['Target'] == target, 'acceso directo normal')
    registry = table(msi, 'Registry')
    require(any(row['Root'] == '1' and row['Name'] == 'SurTicketera' and row['Value'] == '[STARTUPCOMMAND]' for row in registry), 'inicio HKCU')
    conditions = table(msi, 'LaunchCondition')
    require(any('NET48' in row['Condition'] for row in conditions), 'prerrequisito .NET')
    locators = {row['Signature_']: row for row in table(msi, 'RegLocator')}
    require(locators['Net48Release']['Name'] == 'Release' and locators['Net48Release']['Root'] == '2', 'consulta de .NET')
    directories = {row['Directory']: row for row in table(msi, 'Directory')}
    require(directories['SurFolder']['DefaultDir'] == 'DieteticaSur' and directories['SurFolder']['Directory_Parent'] == 'LocalAppDataFolder', 'carpeta privada')
    require(directories['INSTALLFOLDER']['DefaultDir'] == 'Ticketera' and directories['INSTALLFOLDER']['Directory_Parent'] == 'SurFolder', 'carpeta de instalación')
    require('Template: Intel;3082' in run([tool('msiinfo'), 'suminfo', msi]), 'idioma y plataforma')
    with tempfile.TemporaryDirectory(prefix='sur-msi-') as folder:
        run([tool('msiextract'), '-C', folder, msi])
        extracted = list(Path(folder).rglob(binary.name))
        require(len(extracted) == 1 and extracted[0].read_bytes() == binary.read_bytes(), 'contenido embebido idéntico')
        require(len([p for p in Path(folder).rglob('*') if p.is_file()]) == 1, 'sin ejecutables adicionales')
    return {'version': version, 'sha256': hashlib.sha256(msi.read_bytes()).hexdigest(),
            'bytes': msi.stat().st_size, 'applicationSha256': hashlib.sha256(binary.read_bytes()).hexdigest(),
            'verified': ['MSI properties', 'per-user install', 'file version', 'startup preference',
                         'non-advertised shortcut', 'private files preserved', 'embedded executable bytes'],
            'windowsExecutionTested': False}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--publish', action='store_true', help='Copy the inspected MSI into public/downloads.')
    args = parser.parse_args()
    output = ROOT / 'artifacts/ticketera'
    output.mkdir(parents=True, exist_ok=True)
    source = ROOT / 'desktop/ticketera'
    package = ET.parse(source / 'Package.wxs').getroot().find('{*}Package')
    version = package.get('Version')
    require(re.fullmatch(r'\d{1,3}\.\d{1,3}\.\d{1,3}', version), 'formato de versión')
    require('AssemblyFileVersion("' + version + '.0")' in (source / 'SurTicketera.cs').read_text(), 'versión fuente')
    binary = source / 'Dietetica-Sur-Ticketera.exe'
    sources = [source / name for name in ['SurTicketera.cs', 'SecureTransport.cs', 'RawTicket.cs', 'TicketeraUpdate.cs']]
    refs = ['-r:' + name + '.dll' for name in ['System', 'System.Core', 'System.Drawing', 'System.Windows.Forms', 'System.Management', 'System.Security', 'System.Web.Extensions']]
    run([tool('mcs'), '-target:winexe', '-platform:anycpu', '-optimize+', '-codepage:65001',
         '-win32icon:' + str(source / 'sur.ico'), '-out:' + str(binary), *refs, *sources])
    checks = output / 'Checks.exe'
    run([tool('mcs'), '-target:exe', '-main:Checks', '-platform:anycpu', '-optimize+', '-codepage:65001',
         '-out:' + str(checks), *refs, *sources, source / 'Checks.cs'])
    print(run([tool('mono'), checks], env={**os.environ, 'SUR_TEST_BINARY': str(binary)}).strip())
    wxs = output / 'Package-wixl.wxs'
    removals, shortcuts, secure = convert_definition(package, wxs)
    msi = output / 'Instalar-Dietetica-Sur-Ticketera.msi'
    run([tool('wixl'), '-a', 'x86', '-o', msi, wxs])
    remove_table = output / 'RemoveFile.idt'
    write_table(remove_table, ['FileKey', 'Component_', 'FileName', 'DirProperty', 'InstallMode'],
                ['s72', 's72', 'L255', 's72', 'i2'], 'RemoveFile', ['FileKey'], removals)
    run([tool('msibuild'), msi, '-i', remove_table])
    current = {row['Property']: row['Value'] for row in table(msi, 'Property')}
    secured = ';'.join(sorted(set(current.get('SecureCustomProperties', '').split(';')) | set(secure)))
    queries = ["UPDATE `File` SET `Version`='" + version + ".0' WHERE `File`='TicketeraExe'",
               "UPDATE `Property` SET `Value`='" + secured + "' WHERE `Property`='SecureCustomProperties'"]
    for identifier, target in shortcuts:
        queries.append("UPDATE `Shortcut` SET `Target`='" + target + "', `Icon_`='SurIcon', `IconIndex`=0, `ShowCmd`=1 WHERE `Shortcut`='" + identifier + "'")
    for query in queries:
        run([tool('msibuild'), msi, '-q', query])
    run([tool('msibuild'), msi, '-s', package.get('Name'), package.get('Manufacturer'),
         'Intel;' + package.get('Language'), '{' + str(uuid.uuid4()).upper() + '}'])
    report = inspect(msi, binary, version, removals, shortcuts)
    (output / 'verification.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    if args.publish:
        downloads = ROOT / 'public/downloads'
        shutil.copy2(msi, downloads / msi.name)
        manifest = {key: report[key] for key in ['version', 'sha256', 'bytes']}
        manifest.update(format='msi', available=True)
        (downloads / 'sur-ticketera-windows.json').write_text(json.dumps(manifest, indent=2) + '\n')
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
