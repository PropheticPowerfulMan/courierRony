#!/usr/bin/env python3
"""Compose the training guide from local Markdown. No browser or network needed.

Python 3.11+; dependencies: reportlab, Pillow. Run from any directory.
The edition UUID persists for identical Markdown in docs/guide-SIGA-edition.json.
"""
from __future__ import annotations

import argparse
import hashlib
import html
import json
from pathlib import Path
import re
import shutil
import uuid

import reportlab
from reportlab.graphics.barcode import qr
from reportlab.graphics.shapes import Drawing
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfbase.pdfmetrics import Font
from reportlab.platypus import (
    BaseDocTemplate, Flowable, Frame, KeepTogether, PageBreak, PageTemplate,
    Paragraph, Spacer, Table, TableStyle,
)

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'docs/guide-SIGA-autonomie.md'
PUBLIC = ROOT / 'assets/docs/SIGA-guide-autonomie.pdf'
DELIVERY = ROOT.parent / 'livrables/SIGA-guide-autonomie.pdf'
EDITION = ROOT / 'docs/guide-SIGA-edition.json'
PUBLIC_URL = 'https://propheticpowerfulman.github.io/courierRony/assets/docs/SIGA-guide-autonomie.pdf'
BLUE = colors.HexColor('#176795')
YELLOW = colors.HexColor('#d6aa36')
RED = colors.HexColor('#a84955')
INK = colors.HexColor('#223240')
MUTED = colors.HexColor('#5a6974')
LINE = colors.HexColor('#d8e2e6')
PALE = colors.HexColor('#edf4f7')
PAGE_W, PAGE_H = A4
LEFT, RIGHT = 21 * mm, 21 * mm
TOP, BOTTOM = 39 * mm, 20 * mm
WIDTH = PAGE_W - LEFT - RIGHT


def register_fonts():
    folder = ROOT / 'assets/fonts'
    pdfmetrics.registerFont(TTFont('Guide', str(folder / 'v9-source-sans-3-400.ttf')))
    pdfmetrics.registerFont(TTFont('GuideBold', str(folder / 'v9-source-sans-3-700.ttf')))
    # Standard Courier covers the guide's Latin code snippets; all prose embeds
    # the local Source Sans 3 TrueType files, including French Unicode glyphs.
    pdfmetrics.registerFont(Font('GuideCode', 'Courier', 'WinAnsiEncoding'))
    pdfmetrics.registerFontFamily('GuideCode', normal='GuideCode', bold='GuideCode', italic='GuideCode', boldItalic='GuideCode')
    pdfmetrics.registerFontFamily('Guide', normal='Guide', bold='GuideBold', italic='Guide', boldItalic='GuideBold')


def inline(value: str) -> str:
    """Escape Markdown first; support only this guide's inline syntax."""
    value = html.escape(value, quote=False)
    def code(match):
        token=match.group(1)
        rendered=f'<font name="GuideCode" size="8.8" color="#22475f">{token}</font>'
        return f'<link href="{token}">{rendered}</link>' if token.startswith('https://') else rendered
    value = re.sub(r'`([^`]+)`', code, value)
    value = re.sub(r'\*\*([^*]+)\*\*', r'<b>\1</b>', value)
    return value


STYLES = {}


def styles():
    STYLES.update({
        'body': ParagraphStyle('Body', fontName='Guide', fontSize=10.6, leading=14.8, textColor=INK, spaceAfter=8.5),
        'small': ParagraphStyle('Small', fontName='Guide', fontSize=9.1, leading=12.1, textColor=MUTED, spaceAfter=6),
        'title': ParagraphStyle('Title', fontName='GuideBold', fontSize=25, leading=29, textColor=INK, spaceAfter=14),
        'h2': ParagraphStyle('H2', fontName='GuideBold', fontSize=13, leading=17, textColor=BLUE, spaceBefore=8, spaceAfter=7, keepWithNext=True),
        'cell': ParagraphStyle('Cell', fontName='Guide', fontSize=9.2, leading=12.1, textColor=INK),
        'th': ParagraphStyle('TH', fontName='GuideBold', fontSize=9.2, leading=12.1, textColor=colors.white),
        'bullet': ParagraphStyle('Bullet', fontName='Guide', fontSize=10.6, leading=14.8, textColor=INK, leftIndent=13, firstLineIndent=-11, spaceAfter=6),
        'code': ParagraphStyle('Code', fontName='GuideCode', fontSize=9, leading=12.5, textColor=INK, backColor=PALE, borderColor=LINE, borderWidth=.5, borderPadding=9, spaceBefore=4, spaceAfter=12),
        'cover-title': ParagraphStyle('CoverTitle', fontName='GuideBold', fontSize=61, leading=65, textColor=BLUE, spaceBefore=12, spaceAfter=12),
        'cover-sub': ParagraphStyle('CoverSub', fontName='GuideBold', fontSize=24, leading=29, textColor=INK, spaceAfter=18),
        'callout': ParagraphStyle('Callout', fontName='Guide', fontSize=10.7, leading=14.6, textColor=INK),
    })


class Diagram(Flowable):
    def __init__(self, kind):
        super().__init__()
        self.kind = kind
        self.width = WIDTH
        self.height = {'architecture': 142, 'action': 75, 'pdfpath': 77}[kind]

    def draw(self):
        c = self.canv

        def box(x, y, w, h, title, subtitle='', fill=PALE):
            c.setFillColor(fill)
            c.setStrokeColor(LINE)
            c.roundRect(x, y, w, h, 5, fill=1, stroke=1)
            c.setFillColor(INK)
            c.setFont('GuideBold', 10)
            c.drawCentredString(x+w/2, y+h-15, title)
            if subtitle:
                c.setFont('Guide', 8.8)
                c.setFillColor(MUTED)
                c.drawCentredString(x+w/2, y+10, subtitle)

        def arrow(x1, y1, x2, y2):
            c.setStrokeColor(BLUE)
            c.setLineWidth(1)
            c.line(x1, y1, x2, y2)
            p = c.beginPath()
            p.moveTo(x2, y2)
            if abs(x2-x1) > abs(y2-y1):
                p.lineTo(x2-4, y2+2.5); p.lineTo(x2-4, y2-2.5)
            else:
                p.lineTo(x2-2.5, y2+4); p.lineTo(x2+2.5, y2+4)
            p.close()
            c.setFillColor(BLUE)
            c.drawPath(p, fill=1, stroke=0)

        if self.kind == 'architecture':
            box(0, 98, WIDTH, 39, 'Le navigateur charge index.html', 'Structure, CSS et scripts locaux dans un ordre explicite')
            w = (WIDTH-20)/3
            for i, (a, b) in enumerate([
                ('Interface', 'shell + vues des modules'),
                ('Règles métier', 'moteur + modèles'),
                ('Services communs', 'compte, PWA, PDF, retours'),
            ]):
                x = i*(w+10)
                arrow(x+w/2, 98, x+w/2, 88)
                box(x, 46, w, 42, a, b)
            arrow(WIDTH/2, 46, WIDTH/2, 36)
            box(0, 0, WIDTH, 35, 'Sur cet appareil', 'Registres locaux • session d’onglet • fichiers PDF • cache PWA')
        else:
            labels = [('Clic', 'dialogue'), ('Contrôle', 'modèle'), ('Écriture', 'registre'), ('Résultat', 'interface')]
            if self.kind == 'pdfpath':
                labels = [('Contenu', 'module métier'), ('Sceau', 'hors courriers'), ('Composition', 'worker local'), ('Fichier', 'PDF binaire')]
            w = (WIDTH-36)/4
            for i, (a,b) in enumerate(labels):
                x=i*(w+12)
                box(x, 17, w, 44, a, b)
                if i<3: arrow(x+w+2,39,x+w+10,39)


def table(rows, toc=False):
    if toc:
        widths = [WIDTH-35, 35]
    else:
        first = max(len(re.sub(r'`|\*', '', row[0])) for row in rows)
        widths = [WIDTH * (0.37 if first>30 else .31), WIDTH * (0.63 if first>30 else .69)]
    data = [[Paragraph(inline(cell), STYLES['th' if i == 0 and not toc else 'cell']) for cell in row] for i,row in enumerate(rows)]
    t=Table(data, colWidths=widths, hAlign='LEFT', repeatRows=0 if toc else 1)
    commands=[('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),8),('RIGHTPADDING',(0,0),(-1,-1),8),('TOPPADDING',(0,0),(-1,-1),6),('BOTTOMPADDING',(0,0),(-1,-1),6),('LINEBELOW',(0,0),(-1,-1),.4,LINE)]
    if not toc:
        commands += [('BACKGROUND',(0,0),(-1,0),BLUE),('ROWBACKGROUNDS',(0,1),(-1,-1),[colors.white, colors.HexColor('#f4f7f8')])]
    else:
        commands += [('TOPPADDING',(0,0),(-1,-1),2),('BOTTOMPADDING',(0,0),(-1,-1),2),('ALIGN',(1,0),(1,-1),'RIGHT')]
    t.setStyle(TableStyle(commands))
    return t


def callout(text):
    t=Table([[Paragraph(inline(text),STYLES['callout'])]], colWidths=[WIDTH])
    t.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),PALE),('LINEBEFORE',(0,0),(0,0),3,BLUE),('LEFTPADDING',(0,0),(-1,-1),12),('RIGHTPADDING',(0,0),(-1,-1),12),('TOPPADDING',(0,0),(-1,-1),10),('BOTTOMPADDING',(0,0),(-1,-1),10)]))
    return KeepTogether([Spacer(1,3),t,Spacer(1,11)])


def edition_flowables(meta):
    widget=qr.QrCodeWidget(PUBLIC_URL, barLevel='M')
    bounds=widget.getBounds()
    size=29*mm
    drawing=Drawing(size,size,transform=[size/(bounds[2]-bounds[0]),0,0,size/(bounds[3]-bounds[1]),0,0])
    drawing.add(widget)
    text=(f'<b><link href="{PUBLIC_URL}" color="#176795">Accès au manuel</link> · identifiant technique d’édition</b><br/>'
          f'UUIDv4 : {meta["uuid"]}<br/>OID : {meta["oid"]}<br/>'
          f'SHA-256 de la source Markdown :<br/>'
          f'<font name="GuideCode" size="7.8">{meta["sourceSha256"][:32]}<br/>{meta["sourceSha256"][32:]}</font>')
    t=Table([[drawing,Paragraph(text,STYLES['small'])]],colWidths=[36*mm,WIDTH-36*mm])
    t.setStyle(TableStyle([('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),0),('RIGHTPADDING',(0,0),(-1,-1),5)]))
    return [Spacer(1,5),t,Spacer(1,9)]


def parse_page(text, page_index, titles, meta):
    items=[]
    lines=text.strip().splitlines()
    i=0
    while i<len(lines):
        line=lines[i].strip()
        if not line or line.startswith('<!--'):
            i+=1;continue
        if line.startswith('::: '):
            kind=line[4:]
            if kind=='toc':
                # Two balanced columns; each entry points to one actual page.
                rows=[[title,str(n)] for n,title in enumerate(titles,1) if n>=3]
                split=(len(rows)+1)//2
                halves=[]
                for half in (rows[:split],rows[split:]):
                    data=[[Paragraph(f'<link href="#page-{b}">{inline(a)}</link>',STYLES['small']),Paragraph(b,STYLES['small'])] for a,b in half]
                    nested=Table(data,colWidths=[WIDTH/2-27,20])
                    nested.setStyle(TableStyle([('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),0),('RIGHTPADDING',(0,0),(-1,-1),4),('TOPPADDING',(0,0),(-1,-1),1),('BOTTOMPADDING',(0,0),(-1,-1),1),('LINEBELOW',(0,0),(-1,-1),.3,LINE)]))
                    halves.append(nested)
                outer=Table([halves],colWidths=[WIDTH/2,WIDTH/2])
                outer.setStyle(TableStyle([('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),0),('RIGHTPADDING',(0,0),(-1,-1),0)]))
                items += [outer,Spacer(1,10)]
                i+=1;continue
            if kind in ('architecture','action','pdfpath'):
                items += [Diagram(kind),Spacer(1,10)]
                i+=1;continue
            if kind=='edition':
                items += edition_flowables(meta);i+=1;continue
            if kind=='focus':
                block=[];i+=1
                while i<len(lines) and lines[i].strip()!=':::':
                    block.append(lines[i].strip());i+=1
                items.append(callout(' '.join(block)));i+=1;continue
        if line.startswith('```'):
            code=[];i+=1
            while i<len(lines) and not lines[i].startswith('```'):
                code.append(lines[i]);i+=1
            for entry in code:
                if pdfmetrics.stringWidth(entry,'GuideCode',9)>WIDTH-20:
                    raise ValueError(f'Code too wide on page {page_index+1}: {entry}')
            code_html='<br/>'.join(html.escape(s).replace(' ','&#160;') for s in code)
            items.append(Paragraph(code_html,STYLES['code']));i+=1;continue
        if line.startswith('|'):
            rows=[]
            while i<len(lines) and lines[i].strip().startswith('|'):
                cells=[x.strip() for x in lines[i].strip().strip('|').split('|')]
                if not all(re.fullmatch(r':?-+:?',x) for x in cells):rows.append(cells)
                i+=1
            # Generic 3-column keyboard table uses balanced widths.
            if len(rows[0])==3:
                data=[[Paragraph(inline(x),STYLES['th' if n==0 else 'cell']) for x in row] for n,row in enumerate(rows)]
                t=Table(data,colWidths=[WIDTH*.22,WIDTH*.21,WIDTH*.57],repeatRows=1)
                t.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),BLUE),('ROWBACKGROUNDS',(0,1),(-1,-1),[colors.white,PALE]),('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),7),('RIGHTPADDING',(0,0),(-1,-1),7),('TOPPADDING',(0,0),(-1,-1),6),('BOTTOMPADDING',(0,0),(-1,-1),6)]))
                items += [t,Spacer(1,11)]
            else:items += [table(rows),Spacer(1,11)]
            continue
        if line.startswith('# '):
            style='cover-title' if page_index==0 else 'title'
            items.append(Paragraph(inline(line[2:]),STYLES[style]));i+=1;continue
        if line.startswith('## '):
            style='cover-sub' if page_index==0 else 'h2'
            items.append(Paragraph(inline(line[3:]),STYLES[style]));i+=1;continue
        if re.match(r'^(\d+\. |- )',line):
            marker='•' if line.startswith('- ') else line.split('. ',1)[0]+'.'
            content=line[2:] if line.startswith('- ') else line.split('. ',1)[1]
            items.append(Paragraph(f'{marker}  {inline(content)}',STYLES['bullet']));i+=1;continue
        paragraph=[line];i+=1
        while i<len(lines) and lines[i].strip() and not re.match(r'^(#|\||:::|```|<!--|\d+\. |- )',lines[i].strip()):
            paragraph.append(lines[i].strip());i+=1
        items.append(Paragraph(inline(' '.join(paragraph)),STYLES['body']))
    return items


class GuideDoc(BaseDocTemplate):
    def __init__(self,path,titles,version):
        super().__init__(str(path),pagesize=A4,leftMargin=LEFT,rightMargin=RIGHT,topMargin=TOP,bottomMargin=BOTTOM,title='SIGA — Guide d’autonomie',author='SIGA · Documentation pédagogique',subject='Comprendre et faire évoluer SIGA 3.7',pageCompression=1,invariant=1)
        self.titles=titles;self.version=version;self.actual_pages=0
        frame=Frame(LEFT,BOTTOM,WIDTH,PAGE_H-TOP-BOTTOM,leftPadding=0,rightPadding=0,topPadding=0,bottomPadding=0,id='body')
        self.addPageTemplates(PageTemplate(id='Guide',frames=[frame],onPage=self.decorate))

    def decorate(self,c,doc):
        self.actual_pages=max(self.actual_pages,doc.page)
        emblem=str(ROOT/'assets/emblem-rdc.jpg')
        c.saveState()
        c.setFillColor(colors.white);c.rect(0,0,PAGE_W,PAGE_H,fill=1,stroke=0)
        c.saveState();c.setFillAlpha(.035)
        c.drawImage(emblem,(PAGE_W-119*mm)/2,(PAGE_H-119*mm)/2,119*mm,119*mm,mask='auto')
        c.restoreState()
        c.drawImage(emblem,LEFT,PAGE_H-29*mm,20*mm,20*mm,mask='auto')
        c.setFillColor(INK);c.setFont('GuideBold',10)
        c.drawString(LEFT+25*mm,PAGE_H-15*mm,'SIGA · DANTIC')
        c.setFont('Guide',9);c.setFillColor(MUTED)
        c.drawString(LEFT+25*mm,PAGE_H-20*mm,'Documentation pédagogique · République démocratique du Congo')
        c.setFont('GuideBold',8.5);c.drawRightString(PAGE_W-RIGHT,PAGE_H-26*mm,f'ÉDITION {self.version}')
        for n,color in enumerate((BLUE,YELLOW,RED)):
            c.setFillColor(color);c.rect(LEFT+n*WIDTH/3,PAGE_H-33*mm,WIDTH/3,1*mm,fill=1,stroke=0)
        c.setStrokeColor(LINE);c.setLineWidth(.5);c.line(LEFT,16*mm,PAGE_W-RIGHT,16*mm)
        c.setFont('Guide',8);c.setFillColor(MUTED)
        c.drawString(LEFT,11*mm,'Formation · démonstration locale · aucune certification institutionnelle')
        c.setFont('GuideBold',8.5)
        c.drawRightString(PAGE_W-RIGHT,11*mm,f'{doc.page:02} / {len(self.titles):02}')
        if doc.page<=len(self.titles):
            c.bookmarkPage(f'page-{doc.page}')
            c.addOutlineEntry(self.titles[doc.page-1],f'page-{doc.page}',level=0,closed=False)
        c.restoreState()


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output',type=Path,default=PUBLIC)
    parser.add_argument('--no-delivery',action='store_true')
    args=parser.parse_args()
    raw=SOURCE.read_bytes()
    if b'\r' in raw:raise ValueError('Save the Markdown source with LF line endings before generating its exact SHA-256.')
    source=raw.decode('utf-8')
    version=re.search(r'guide-version:\s*([^ ]+)',source).group(1)
    source_hash=hashlib.sha256(raw).hexdigest()
    old=json.loads(EDITION.read_text('utf-8')) if EDITION.exists() else {}
    uid=old.get('uuid') if old.get('sourceSha256')==source_hash else str(uuid.uuid4())
    if uuid.UUID(uid).version!=4:raise ValueError('Edition must use UUIDv4')
    meta={'version':version,'date':'2026-12-04','uuid':uid,'oid':f'2.25.{uuid.UUID(uid).int}','source':'docs/guide-SIGA-autonomie.md','sourceSha256':source_hash,'publicUrl':PUBLIC_URL,'notice':'Navigation QR only; not an ECDSA application report seal or institutional certificate.'}
    chunks=re.split(r'<!-- page:\s*(.*?)\s*-->',source)
    titles=chunks[1::2];pages=chunks[2::2]
    register_fonts();styles()
    args.output.parent.mkdir(parents=True,exist_ok=True)
    flow=[]
    for index,body in enumerate(pages):
        if index:flow.append(PageBreak())
        flow.extend(parse_page(body,index,titles,meta))
    doc=GuideDoc(args.output,titles,version)
    doc.build(flow)
    if doc.actual_pages!=len(pages):
        raise ValueError(f'Unexpected page overflow: {doc.actual_pages} instead of {len(pages)}. Rebalance source, never silently clip.')
    # External integrity value, deliberately absent from the PDF itself.
    meta['pdfSha256']=hashlib.sha256(args.output.read_bytes()).hexdigest()
    EDITION.write_text(json.dumps(meta,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    if not args.no_delivery:
        DELIVERY.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(args.output,DELIVERY)
    print(json.dumps({'ok':True,'pages':doc.actual_pages,'bytes':args.output.stat().st_size,'output':str(args.output),'delivery':str(DELIVERY) if not args.no_delivery else None,'sourceSha256':source_hash},ensure_ascii=False))


if __name__=='__main__':main()
