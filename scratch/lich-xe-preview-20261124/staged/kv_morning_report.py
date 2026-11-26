#!/usr/bin/env python3
import csv, datetime as dt, gzip, json, time, urllib.parse, urllib.request
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent / '.python-libs'))
from delivery_routes import delivery_warehouse
from PIL import Image, ImageDraw, ImageFont
ROOT=Path('.').resolve(); DATA=ROOT/'data/kiotviet'; TZ=dt.timezone(dt.timedelta(hours=7))
WAREHOUSES=['Tổng kho YAGAMI','KHO YAGAMI BÌNH DƯƠNG']; CODES=['SML','SMN','SLTL','MYG']
def env():
 d={}
 for l in (ROOT/'config/.env.kiotviet').read_text(encoding='utf-8').splitlines():
  l=l.strip()
  if l and not l.startswith('#') and '=' in l:
   k,v=l.split('=',1); d[k.strip()]=v.strip().strip('"').strip("'")
 return d
def hj(req,to=90):
 with urllib.request.urlopen(req,timeout=to) as r: return json.loads(r.read().decode('utf-8'))
def tok(e):
 data=urllib.parse.urlencode({'scopes':e.get('KIOTVIET_SCOPE','PublicApi.Access'),'grant_type':'client_credentials','client_id':e['KIOTVIET_CLIENT_ID'],'client_secret':e['KIOTVIET_CLIENT_SECRET']}).encode()
 return hj(urllib.request.Request(e.get('KIOTVIET_AUTH_URL','https://id.kiotviet.vn/connect/token'),data=data,headers={'Content-Type':'application/x-www-form-urlencoded'},method='POST'),30)['access_token']
def api(e,t,path,params):
 url=e.get('KIOTVIET_API_URL','https://public.kiotapi.com').rstrip()+path
 if params: url+='?'+urllib.parse.urlencode(params)
 return hj(urllib.request.Request(url,headers={'Authorization':'Bearer '+t,'Retailer':e['KIOTVIET_RETAILER']}),90)
def all_(e,t,path,params,maxp=None):
 out=[]; cur=0; total=None; ps=int(params.get('pageSize',100)); p=0
 while True:
  q=dict(params); q['currentItem']=cur; o=api(e,t,path,q); arr=o.get('data',[]) if isinstance(o,dict) else []
  total=o.get('total') if total is None and isinstance(o,dict) else total
  if not arr: break
  out+=arr; cur+=len(arr); p+=1
  if (total is not None and cur>=int(total)) or len(arr)<ps or (maxp and p>=maxp): break
  time.sleep(.12)
 return out,total
def flat(x):
 r={}
 for k,v in x.items(): r[k]=json.dumps(v,ensure_ascii=False) if isinstance(v,(list,dict)) else v
 return r
def wc(path,rows):
 path.parent.mkdir(parents=True,exist_ok=True); fs=[]
 for r in rows:
  for k in r:
   if k not in fs: fs.append(k)
 with path.open('w',encoding='utf-8',newline='') as f:
  w=csv.DictWriter(f,fieldnames=fs,extrasaction='ignore'); w.writeheader(); w.writerows(rows)
def raw(name,items,stamp,synced):
 d=DATA/'raw'/dt.datetime.now(TZ).strftime('%Y-%m-%d'); d.mkdir(parents=True,exist_ok=True)
 with gzip.open(d/f'{name}-{stamp}.jsonl.gz','wt',encoding='utf-8') as f:
  for it in items: f.write(json.dumps({'source':'KiotViet','endpoint':name,'syncId':stamp,'syncedAt':synced,'data':it},ensure_ascii=False)+'\n')
def parse_local(s): return dt.datetime.fromisoformat(s[:19]) if s else None
def money(x): return f"{float(x or 0):,.0f}".replace(',','.')
def num(x):
 f=float(x or 0); return str(int(f)) if abs(f-int(f))<1e-9 else (f"{f:,.2f}".replace(',','X').replace('.',',').replace('X','.'))
def strip_name(n):
 n=str(n or '').strip()
 for pref in ['YAGAMI ','HAKIMI ','CHIBA ']:
  if n.upper().startswith(pref): return n[len(pref):]
 return n
def day_label(now): return ['thứ hai','thứ ba','thứ tư','thứ năm','thứ sáu','thứ bảy','chủ nhật'][now.weekday()]
def day_kb(now): return ['THỨ 2','THỨ 3','THỨ 4','THỨ 5','THỨ 6','THỨ 7','CHỦ NHẬT'][now.weekday()]
def wh_display(kbwh): return 'KHO YAGAMI BÌNH DƯƠNG' if kbwh=='BINH_DUONG' else 'Tổng kho YAGAMI'
def sync_all(now):
 e=env(); t=tok(e); stamp=dt.datetime.utcnow().strftime('%Y%m%dT%H%M%SZ'); synced=dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat(); meta={'syncId':stamp,'startedAt':synced,'entities':{},'errors':[]}
 products=[]; orders=[]; invoices=[]
 for n,p,pa in [('branches','/branches',{'pageSize':100}),('customers','/customers',{'pageSize':100}),('products','/products',{'pageSize':100,'includeInventory':'true'}),('orders','/orders',{'pageSize':100,'orderBy':'purchaseDate','orderDirection':'Desc','status':1})]:
  its,total=all_(e,t,p,pa); raw(n,its,stamp,synced); wc(DATA/f'normalized/{n}.csv',[flat(x) for x in its]); meta['entities'][n]={'ok':True,'count':len(its),'apiTotal':total}
  if n=='products': products=its
  elif n=='orders': orders=its
  elif n=='invoices': invoices=its
 inv=[]
 for p in products:
  for i in p.get('inventories') or []:
   r={k:i.get(k) for k in ['productId','productCode','productName','branchId','branchName','cost','onHand','reserved','actualReserved','onOrder','isActive']}; r['available']=(r.get('onHand') or 0)-(r.get('reserved') or 0); r['syncedAt']=synced; inv.append(r)
 wc(DATA/'normalized/inventory-current.csv',inv); meta['finishedAt']=dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat(); (DATA/'metadata').mkdir(parents=True,exist_ok=True); (DATA/'metadata/latest-sync.json').write_text(json.dumps(meta,ensure_ascii=False,indent=2),encoding='utf-8')
 return synced,inv,orders,invoices

def make_stock_image(now,sync_local,need,invmap,warn_shortage):
 Path('outputs').mkdir(exist_ok=True)
 font_dir=ROOT/'assets/fonts'
 reg=font_dir/'NotoSans-Regular.ttf'
 bold=font_dir/'NotoSans-Bold.ttf'
 def font(path,size):
  try:
   return ImageFont.truetype(str(path),size=size)
  except Exception:
   return ImageFont.load_default(size=size)
 head_font=font(bold,18)
 body_font=font(reg,20)
 body_bold=font(bold,20)
 # only the table: no title, no timestamp/note, no footer summary
 W,H=964,566
 img=Image.new('RGB',(W,H),'#ffffff'); d=ImageDraw.Draw(img)
 def center(x,y,w,text,font=body_font,fill='#111827'):
  bbox=d.textbbox((0,0),str(text),font=font); tw=bbox[2]-bbox[0]
  d.text((x+(w-tw)/2,y),str(text),font=font,fill=fill)
 def t(x,y,text,font=body_font,fill='#111827'):
  d.text((x,y),str(text),font=font,fill=fill)
 def rect(box,fill,outline=None,w=1):
  d.rectangle(box,fill=fill,outline=outline,width=w)
 cols=[('Kho',0,230),('Mã',230,82),('Cần',312,104),('Tồn',416,104),('Giữ',520,104),('Khả dụng',624,128),('Trạng thái',752,212)]
 y=0; hh=42; rh=45
 rect((0,y,964,y+hh),'#1e40af')
 for name,x,w in cols:
  center(x,y+10,w,name,head_font,'#ffffff')
 y+=hh
 for wname in WAREHOUSES:
  rect((0,y,964,y+34),'#dbeafe')
  t(12,y+6,wname,head_font,'#1e3a8a')
  y+=34
  for c in CODES:
   im=invmap[wname][c]
   can=need[wname][c]
   onhand=im['onHand']
   avail=im['available']
   shortage=can-avail
   is_short=shortage>0
   is_note=(not is_short) and onhand>0 and avail < onhand*0.15
   if is_short:
    status=f'Thiếu {num(shortage)}'; bg='#fee2e2'; st_color='#b91c1c'
   elif is_note:
    status='Lưu ý'; bg='#fef9c3'; st_color='#a16207'
   else:
    status='Đủ'; bg='#ffffff'; st_color='#047857'
   rect((0,y,964,y+rh),bg,'#cbd5e1')
   vals=['',c,num(can),num(onhand),num(im['reserved']),num(avail),status]
   for (name,x,w),val in zip(cols,vals):
    if name=='Mã': center(x,y+10,w,val,body_bold,'#111827')
    elif name in ['Cần','Tồn','Giữ','Khả dụng']: center(x,y+10,w,val,body_font,'#111827')
    elif name=='Trạng thái': center(x,y+10,w,val,body_bold,st_color)
   y+=rh
  if wname != WAREHOUSES[-1]:
   y+=10
 # crop to actual table height
 img=img.crop((0,0,W,y))
 out=Path('outputs/stock-watch-table.png')
 img.save(out)
 return out

def write_report(text,report):
 out=Path('outputs'); out.mkdir(exist_ok=True); (out/'morning-report.txt').write_text(text,encoding='utf-8')
 tmp=out/'morning-report.json.tmp'; tmp.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding='utf-8'); tmp.replace(out/'morning-report.json')

def main():
 now=dt.datetime.now(TZ)
 try:
  synced,inv,orders,invoices=sync_all(now); sync_local=dt.datetime.fromisoformat(synced).astimezone(TZ)
 except Exception as ex:
  msg=f"📌 Báo cáo sáng hôm nay\n{day_label(now).capitalize()}, {now.strftime('%d/%m/%Y')}\n" + (f"Báo cáo bù theo dữ liệu hiện tại lúc {now.strftime('%H:%M')}\n" if now.strftime('%H%M')>'0800' else '') + f"\nLỖI DỮ LIỆU: Chưa đồng bộ được KiotViet mới nên em không gửi báo cáo như số chắc chắn.\nChi tiết lỗi: {ex}"
  write_report(msg,{'schemaVersion':1,'reportType':'morning-order-schedule','generatedAt':now.isoformat(),'timezone':'Asia/Bangkok','status':'error','summary':msg,'error':str(ex),'metrics':{},'warehouses':[],'alerts':[str(ex)]}); print(msg); return
 cutoff=now.replace(tzinfo=None); kb=json.load(open(ROOT/'data/yagami-knowledge-base/yagami-branch-warehouse-map.json',encoding='utf-8'))
 dkb=day_kb(now); sched=[b for b in kb['branches'] if b.get('status')=='ACTIVE' and b.get('day')==dkb and b.get('customerCode')]; sc={b['customerCode']:b for b in sched}
 external=[b for b in kb['branches'] if b.get('status')=='ACTIVE' and b.get('customerCode') and (b.get('day')=='GỬI XE NGOÀI' or b.get('routeType')=='EXTERNAL_VEHICLE')]; exc={b['customerCode']:b for b in external}
 temp=[o for o in orders if o.get('statusValue')=='Phiếu tạm' and parse_local(o.get('purchaseDate')) and parse_local(o.get('purchaseDate'))<=cutoff]
 in_sched=[o for o in temp if o.get('customerCode') in sc]
 ext_today=[o for o in temp if o.get('customerCode') in exc and o.get('customerCode') not in sc]
 out_sched=[o for o in temp if o.get('customerCode') not in sc and o.get('customerCode') not in exc]
 branch_with=set(o.get('customerCode') for o in in_sched); miss=[b for b in sched if b['customerCode'] not in branch_with]
 by_wh={w:[] for w in WAREHOUSES}; miss_wh={w:[] for w in WAREHOUSES}; out_wh={w:[] for w in WAREHOUSES}; ext_wh={w:[] for w in WAREHOUSES}
 for o in in_sched:
  w=delivery_warehouse(kb,sc[o['customerCode']],o.get('branchName'))
  if w in by_wh: by_wh[w].append(o)
 for b in miss: miss_wh[delivery_warehouse(kb,b)].append(b)
 for o in out_sched:
  if o.get('branchName') in out_wh: out_wh[o.get('branchName')].append(o)
 for o in ext_today:
  b=exc.get(o.get('customerCode')) or {}; w=wh_display(b.get('warehouse'))
  if w in ext_wh: ext_wh[w].append(o)
 need={w:{c:0 for c in CODES} for w in WAREHOUSES}
 for o in in_sched + ext_today:
  if o in ext_today:
   b=exc.get(o.get('customerCode')) or {}; w=wh_display(b.get('warehouse'))
  else:
   w=o.get('branchName')
  if w not in need: continue
  for it in o.get('orderDetails') or []:
   c=str(it.get('productCode','')).upper()
   if c in CODES: need[w][c]+=float(it.get('quantity') or 0)
 invmap={w:{c:{'onHand':0,'reserved':0,'available':0} for c in CODES} for w in WAREHOUSES}
 for r in inv:
  w=r.get('branchName'); c=str(r.get('productCode','')).upper()
  if w in invmap and c in CODES: invmap[w][c]={'onHand':float(r.get('onHand') or 0),'reserved':float(r.get('reserved') or 0),'available':float(r.get('available') or 0)}
 stock_warn=[]
 for w in WAREHOUSES:
  for c in CODES:
   shortage=need[w][c]-invmap[w][c]['available']
   if shortage>0: stock_warn.append(f"{w}: {c} thiếu {num(shortage)}")
 warn=list(stock_warn)
 if miss: warn.append(f"{len(miss)} chi nhánh chưa đặt")
 mainwarn='; '.join(warn) if warn else 'Không có cảnh báo chính'; is_late=now.strftime('%H%M')>'0800'
 stock_img=make_stock_image(now,sync_local,need,invmap,stock_warn)
 lines=['📌 Báo cáo sáng hôm nay',f"{day_label(now).capitalize()}, {now.strftime('%d/%m/%Y')}"]
 if is_late: lines.append(f"Báo cáo bù theo dữ liệu hiện tại lúc {now.strftime('%H:%M')}")
 lines += [f"Mốc dữ liệu đơn hàng: tất cả phiếu tạm tính đến {now.strftime('%H:%M')}",f"Dữ liệu tồn kho lấy từ KiotViet đồng bộ lúc {sync_local.strftime('%H:%M')}",'✅ Kết luận nhanh:',f"• Lịch {day_label(now)}: {len(sched)} chi nhánh",f"• Chi nhánh đã đặt: {len(branch_with)} chi nhánh / {len(in_sched)} phiếu / {money(sum(float(o.get('total') or 0) for o in in_sched))}đ",f"• Chi nhánh chưa đặt: {len(miss)} chi nhánh",f"• Gửi xe ngoài hôm nay: {len(ext_today)} phiếu / {money(sum(float(o.get('total') or 0) for o in ext_today))}đ",f"• Đơn ngoài lịch khác: {len(out_sched)} phiếu / {money(sum(float(o.get('total') or 0) for o in out_sched))}đ",f"• Cảnh báo chính: {mainwarn}",'','🚚 Đóng hàng theo lịch','']
 for w in WAREHOUSES:
  arr=by_wh[w]; bcnt=len(set(o.get('customerCode') for o in arr)); total=sum(float(o.get('total') or 0) for o in arr); names=[]; seen=set()
  for o in arr:
   cc=o.get('customerCode')
   if cc not in seen: seen.add(cc); names.append(strip_name(o.get('customerName')))
  lines += [f"🏭 {w}:",f"• {bcnt} chi nhánh / {len(arr)} phiếu / {money(total)}đ",'• '+(', '.join(names) if names else 'không có'),'']
 lines += ['📍 Chi nhánh chưa đặt:']
 for w in WAREHOUSES: lines.append(f"• {w}: {', '.join(strip_name(b.get('canonicalName')) for b in miss_wh[w]) if miss_wh[w] else 'không có'}")
 lines += ['', '🚛 Gửi xe ngoài hôm nay:']
 for w in WAREHOUSES:
  arr=ext_wh[w]; names=[]; seen=set()
  for o in arr:
   cc=o.get('customerCode')
   if cc not in seen:
    seen.add(cc); b=exc.get(cc) or {}; names.append(b.get('canonicalName') or o.get('customerName') or '')
  lines.append(f"• {w}: {len(set(o.get('customerCode') for o in arr))} chi nhánh / {len(arr)} phiếu / {money(sum(float(o.get('total') or 0) for o in arr))}đ — {', '.join(names) if names else 'không có'}")
 lines += ['', '🧾 Đơn ngoài lịch khác:']
 for w in WAREHOUSES:
  arr=out_wh[w]; lines.append(f"• {w}: {len(arr)} phiếu / {money(sum(float(o.get('total') or 0) for o in arr))}đ")
 lines += ['', '📦 4 mã siết tồn — đơn theo lịch + gửi xe ngoài']
 for w in WAREHOUSES:
  lines.append(f"🏭 {w}:")
  for c in CODES:
   im=invmap[w][c]; shortage=need[w][c]-im['available']
   note=f" | thiếu {num(shortage)}" if shortage>0 else ''
   lines.append(f"• {c}: cần {num(need[w][c])} | tồn {num(im['onHand'])} | giữ {num(im['reserved'])} | khả dụng {num(im['available'])}{note}")
  lines.append('')
 lines.append('⚠️ Cần theo dõi:')
 if warn:
  for w in warn: lines.append(f"• {w}")
 else: lines.append('• Không có cảnh báo chính')
 text='\n'.join(lines).rstrip()+"\n"
 report={'schemaVersion':1,'reportType':'morning-order-schedule','generatedAt':now.isoformat(),'timezone':'Asia/Bangkok','status':'ok','summary':text,'dataFreshness':{'ordersAsOf':now.isoformat(),'inventorySyncedAt':sync_local.isoformat()},'metrics':{'scheduledBranches':len(sched),'orderedBranches':len(branch_with),'missingBranches':len(miss),'scheduledOrders':len(in_sched),'scheduledRevenue':sum(float(o.get('total') or 0) for o in in_sched),'externalOrders':len(ext_today),'externalRevenue':sum(float(o.get('total') or 0) for o in ext_today),'otherScheduleOrders':len(out_sched),'otherScheduleRevenue':sum(float(o.get('total') or 0) for o in out_sched),'stockWarningCount':len(stock_warn)},'warehouses':[{'name':w,'scheduled':{'branches':len(set(o.get('customerCode') for o in by_wh[w])),'orders':len(by_wh[w]),'revenue':sum(float(o.get('total') or 0) for o in by_wh[w]),'branchNames':list(dict.fromkeys(strip_name(o.get('customerName')) for o in by_wh[w] if o.get('customerName')))},'missingBranches':[{'code':b.get('customerCode'),'name':strip_name(b.get('canonicalName'))} for b in miss_wh[w]],'external':{'branches':len(set(o.get('customerCode') for o in ext_wh[w])),'orders':len(ext_wh[w]),'revenue':sum(float(o.get('total') or 0) for o in ext_wh[w])},'otherSchedule':{'orders':len(out_wh[w]),'revenue':sum(float(o.get('total') or 0) for o in out_wh[w])}} for w in WAREHOUSES],'stockWarnings':[{'warehouse':w,'productCode':c,'needed':need[w][c],'available':invmap[w][c]['available'],'shortage':need[w][c]-invmap[w][c]['available']} for w in WAREHOUSES for c in CODES if need[w][c]>invmap[w][c]['available']],'alerts':warn}
 write_report(text,report); print(text)
if __name__=='__main__': main()
