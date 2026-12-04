#!/usr/bin/env python3
"""Validate guide text/metadata/layout and render EVERY page with Poppler.

Python: pypdf, Pillow. pdftoppm on PATH, or --poppler /absolute/path/pdftoppm.
Renders are QA artifacts under ignored .preview/guide-autonomie/ by default.
Review contact sheets AND individual pages; extraction alone is insufficient.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess

from PIL import Image, ImageDraw, ImageFont
from pypdf import PdfReader

ROOT=Path(__file__).resolve().parents[2]


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pdf',type=Path,default=ROOT/'assets/docs/SIGA-guide-autonomie.pdf')
    parser.add_argument('--output',type=Path,default=ROOT/'.preview/guide-autonomie')
    parser.add_argument('--poppler',type=Path)
    args=parser.parse_args()
    output=args.output;output.mkdir(parents=True,exist_ok=True)
    meta=json.loads((ROOT/'docs/guide-SIGA-edition.json').read_text('utf-8'))
    source=(ROOT/'docs/guide-SIGA-autonomie.md').read_bytes()
    assert hashlib.sha256(source).hexdigest()==meta['sourceSha256']
    assert hashlib.sha256(args.pdf.read_bytes()).hexdigest()==meta.get('pdfSha256'),'PDF differs from edition metadata; regenerate before publishing.'
    reader=PdfReader(args.pdf)
    titles=re.findall(r'<!-- page:\s*(.*?)\s*-->',source.decode('utf-8'))
    assert len(reader.pages)==len(titles), (len(reader.pages),len(titles))
    all_text=[];page_stats=[]
    for index,page in enumerate(reader.pages,1):
        text=page.extract_text();all_text.append(text)
        assert 'SIGA · DANTIC' in text,(index,'header')
        assert 'institutionnelle' in text,(index,'footer')
        assert len(text)>400,(index,'possibly empty')
        assert abs(float(page.mediabox.width)-595.276)<1
        assert abs(float(page.mediabox.height)-841.89)<1
        assert '\ufffd' not in text,(index,'replacement character')
        positions=[]
        def visit(value,cm,tm,font,size):
            x=cm[0]*tm[4]+cm[2]*tm[5]+cm[4]
            y=cm[1]*tm[4]+cm[3]*tm[5]+cm[5]
            if value.strip():positions.append({'text':value.strip(),'x':x,'y':y,'size':size})
        page.extract_text(visitor_text=visit)
        # Text below footer or beyond media boundaries suggests overflow.
        assert all(-1<=v['x']<=596 and -1<=v['y']<=843 for v in positions),(index,'outside media')
        assert page.get_contents().get_data().count(b' Do')>=2,(index,'header/watermark image missing')
        page_stats.append({'page':index,'title':titles[index-1],'characters':len(text),'images':len(page.images)})
    full='\n'.join(all_text)
    assert meta['uuid'] in full and meta['oid'] in full
    assert len(reader.outline)==len(titles),'Missing document bookmarks'
    assert len(reader.pages[1].get('/Annots',[]))>=len(titles)-2,'Missing table-of-contents links'
    assert meta['sourceSha256'] in full.replace('\n','').replace(' ','')
    for term in ['attendance-model.js','keyboard.js','account-auth.js','Ctrl+N','PBKDF2','GitHub','600 000','NIST','2.25','prototype-source.json']:
        assert term in full,term
    assert all(row['images']>=1 for row in page_stats),'Missing emblem image'
    (output/'texte-extrait.txt').write_text(full,encoding='utf-8')
    exe=args.poppler or shutil.which('pdftoppm')
    if not exe:
        candidate=Path(os.environ.get('USERPROFILE',''))/'.cache/codex-runtimes/codex-primary-runtime/dependencies/native/poppler/Library/bin/pdftoppm.exe'
        if candidate.exists():exe=candidate
    if not exe:raise SystemExit('pdftoppm is required to render every page; use --poppler.')
    subprocess.run([str(exe),'-r','96','-png',str(args.pdf),str(output/'page')],check=True,timeout=180)
    images=sorted(output.glob('page-*.png'))
    assert len(images)==len(titles)
    # Four pages per sheet, large enough for a complete visual sweep.
    for start in range(0,len(images),4):
        sheet=Image.new('RGB',(1120,1640),'#dce3e7');draw=ImageDraw.Draw(sheet)
        for offset,path in enumerate(images[start:start+4]):
            with Image.open(path) as img:
                img.thumbnail((532,768))
                x=18+(offset%2)*558;y=26+(offset//2)*812
                sheet.paste(img,(x,y));draw.text((x,y-18),f'Page {start+offset+1:02}',fill='#223240')
        sheet.save(output/f'contact-{start+1:02}-{min(start+4,len(images)):02}.png')
    report={'ok':True,'pages':len(reader.pages),'bytes':args.pdf.stat().st_size,'pdfSha256':hashlib.sha256(args.pdf.read_bytes()).hexdigest(),'sourceSha256':meta['sourceSha256'],'allPagesRendered':True,'pageStats':page_stats,'note':'Text checks passed; inspect rendered pages visually before delivery.'}
    (output/'verification.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps({k:v for k,v in report.items() if k!='pageStats'},ensure_ascii=False))


if __name__=='__main__':main()
