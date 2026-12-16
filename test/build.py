"""Generate isolated test edition from the same compiled website and frontend source."""
import os, re, shutil, subprocess, hashlib
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
DIST=ROOT/'dist'
TEST=DIST/'test'
# The production build remains unchanged. Reuse its static resources.
if TEST.exists(): shutil.rmtree(TEST)
TEST.mkdir()
for item in DIST.iterdir():
    if item == TEST: continue
    target=TEST/item.name
    if item.is_dir(): shutil.copytree(item,target)
    else: shutil.copy2(item,target)
shutil.copy2(ROOT/'test/mock-client.js',TEST/'mock-client.js')
# Replace the import in the test-only builds. Every client instance uses the
# same synchronous local mock. The production assets were already assembled.
shim="export const createClient = (...args) => globalThis.OPTSCHMockClient.createClient(...args);\n"
for source in ['ranking','osc']:
    folder=ROOT/'sources'/source
    (folder/'test-client-shim.js').write_text(shim)
    changed=[]
    for f in (folder/'src').rglob('*'):
        if f.suffix not in {'.js','.jsx','.ts','.tsx','.mjs'} or not f.is_file(): continue
        old=f.read_text()
        if '@supabase/supabase-js' not in old: continue
        relative=os.path.relpath(folder/'test-client-shim.js', f.parent).replace(os.sep,'/')
        if not relative.startswith('.'):relative='./'+relative
        f.write_text(old.replace('@supabase/supabase-js',relative))
        changed.append((f,old))
    tmp=ROOT/('test-build-'+source)
    try:
        subprocess.run(['npm','run','build','--','--base','./','--outDir',str(tmp),'--emptyOutDir'],cwd=folder,check=True)
        for file in tmp.iterdir():
            if file.name=='index.html':continue
            if file.is_dir():shutil.copytree(file,TEST/source/file.name,dirs_exist_ok=True)
            else:shutil.copy2(file,TEST/source/file.name)
        # Keep injected shared nav, terms, and calendar from the regular build.
        dest=TEST/source/'index.html'
        prod=dest.read_text()
        rebuilt=(tmp/'index.html').read_text()
        for tag in ['script','link']:
            p=r'<'+tag+r'\b[^>]*(?:src|href)="\./assets/[^"]+"[^>]*>(?:</script>)?'
            original=re.findall(p,prod)
            new=re.findall(p,rebuilt)
            for x in original:prod=prod.replace(x,'')
            prod=prod.replace('</head>','\n'.join(new)+'\n</head>',1)
        dest.write_text(prod)
    finally:
        for f,old in changed:f.write_text(old)
        shutil.rmtree(tmp,ignore_errors=True)
# Rebuild the other bundled frontends against the same mock module.
folder=ROOT/'sources/ranking'
for name,entry in [('supercup','supercup-entry.js'),('season-management','season-management-entry.js')]:
    f=folder/entry
    old=f.read_text()
    cfg=folder/('vite.'+name+'.config.mjs')
    oldcfg=cfg.read_text()
    f.write_text(old.replace('@supabase/supabase-js','./test-client-shim.js'))
    cfg.write_text(oldcfg.replace("'dist/"+name+"'","'dist/test/"+name+"'"))
    try:subprocess.run(['./node_modules/.bin/vite','build','--config',cfg.name],cwd=folder,check=True)
    finally:f.write_text(old);cfg.write_text(oldcfg)
# The static pages, OHC included, receive the in-browser client before scripts.
(TEST/'optsch-supabase.js').write_text('window.supabase={createClient:window.OPTSCHMockClient.createClient};\n')
# Remove obsolete published standalone demo pages. Source remains available in git.
for f in list(DIST.rglob('test-2027.html')):
    f.unlink()
# Disable production-only URLs in the test pages and namespace routes.
routes=['ranking','osc','ohc','supercup','privacy','profiel','xp','meldingen','spelerbeheer','season-management','voorwaarden','privacystatement','registreren','inschrijven','osc-spelers']
route=re.compile(r'(?P<quote>["\x27`])/(?P<path>(?:'+ '|'.join(routes)+r')(?:/[^"\x27`\s<>]*)?)(?P=quote)')
def rewrite(s):
    s=s.replace('https://lnlaqrljtwrxtfsyotnn.supabase.co','https://optsch-test.invalid')
    s=s.replace('https://barloss94.github.io/optschcg/','/test/cashgame/')
    s=s.replace('https://optsch.eu/','/test/').replace('https://www.optsch.eu/','/test/')
    s=route.sub(lambda m:m['quote']+'/test/'+m['path']+m['quote'],s)
    s=re.sub(r'(location\.(?:href|assign|replace)\s*(?:=|\()\s*["\x27])/(["\x27])',r'\1/test/\2',s)
    # Agreement redirects use absolute paths and allowlists.
    s=s.replace("allowed=['/',","allowed=['/test/',").replace("return '/';","return '/test/';")
    return s
for f in TEST.rglob('*'):
    if not f.is_file() or f.name=='mock-client.js' or f.suffix not in {'.html','.js','.mjs','.css'}:continue
    s=rewrite(f.read_text(errors='strict'))
    if f.suffix=='.html':
        # No CDN JS, auth network, WebSocket, push, external images or form posts.
        s=re.sub(r'<script\b[^>]*src=["\x27]https?://[^>]+>\s*</script>', '',s,flags=re.I)
        s=re.sub(r'<script\b[^>]*src=["\x27][^"\x27]*test-roles\.js[^"\x27]*["\x27][^>]*>\s*</script>', '',s,flags=re.I)
        s=re.sub(r'<link\b[^>]*rel=["\x27]manifest["\x27][^>]*>', '',s,flags=re.I)
        s=re.sub(r'<meta\b[^>]*http-equiv=["\x27]Content-Security-Policy["\x27][^>]*>', '',s,flags=re.I)
        relative=os.path.relpath(TEST/'mock-client.js',f.parent).replace(os.sep,'/')+'?v='+hashlib.sha256((TEST/'mock-client.js').read_bytes()).hexdigest()[:12]
        inject='<meta name="robots" content="noindex,nofollow"><meta http-equiv="Content-Security-Policy" content="default-src \'self\'; connect-src \'none\'; script-src \'self\' \'unsafe-inline\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data: blob:; font-src \'self\' data:; worker-src \'none\'; object-src \'none\'; form-action \'none\'; base-uri \'none\'"><script src="'+relative+'"></script>'
        s=re.sub(r'<head(?:\s[^>]*)?>',lambda m:m.group()+inject,s,count=1,flags=re.I)
        if 'mock-client.js' not in s:raise RuntimeError('No mock boot: '+str(f))
        s=s.replace('<title>','<title>TEST · ',1)
    f.write_text(s)
# Original C-game is a separate application. Do not send testers to the real one.
cash=TEST/'cashgame';cash.mkdir(exist_ok=True)
(cash/'index.html').write_text('''<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'none'; script-src 'self'; object-src 'none'; form-action 'none'"><title>TEST · C-game</title><link rel="stylesheet" href="../app.css"><script src="../mock-client.js"></script></head><body class="optsch-central"><main class="site"><h1>C-game</h1><p>Deze afzonderlijke applicatie is nog niet opgenomen in de centrale broncode. De productiesite blijft gesloten vanuit deze testomgeving.</p><a href="../">Terug naar OPTSCH</a></main></body></html>''')
for page in ['index.html','ranking/index.html','osc/index.html','ohc/index.html','supercup/index.html','inschrijven/index.html','profiel/index.html','meldingen/index.html']:
    assert 'mock-client.js' in (TEST/page).read_text(),page
print('Isolated test copy built:',len(list(TEST.rglob('*.html'))),'HTML pages')
