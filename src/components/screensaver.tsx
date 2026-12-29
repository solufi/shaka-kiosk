'use client';

import {GiftBanner,giftRequest,type Offer} from "./checkout-gift";
import { NewProductBadge, SpecialBadge, verifiedDiscount } from "./new-product-badge";
import {useEffect,useRef,useState} from 'react';
import type {DisplayLayout} from '@/lib/display-layout';
import {isSpecial,showcaseProducts,type ShowcaseProduct} from '@/lib/showcase';
import {localProductPhoto} from '@/lib/product-images';

interface Media {id:string;filename:string;url:string;mediaType?:'image'|'video'}
interface Config {enabled?:boolean;durationSeconds?:number;images:Media[];overlayTitle?:string;overlaySubtitle?:string;overlayColor?:string}
const OFFER_PERIOD_MS=45_000;
const OFFER_VISIBLE_MS=12_000;
const money=new Intl.NumberFormat('fr-CA',{style:'currency',currency:'CAD'});
const shaka='/Shaka_Transparent.png';

// Check the actual photo on this Pi. Fleet can deliver the stock before its image files.
function useAvailablePhotos(sources: string[]) {
  const sourceKey = JSON.stringify([...new Set(sources)].sort());
  const available = useRef(new Set<string>());
  const [photos, setPhotos] = useState<ReadonlySet<string>>(() => new Set());

  function discard(source: string) {
    if (available.current.delete(source)) setPhotos(new Set(available.current));
  }

  useEffect(() => {
    const wanted: string[] = JSON.parse(sourceKey);
    let active = true;
    const pending = new Map<string, HTMLImageElement>();
    for (const source of available.current) {
      if (!wanted.includes(source)) discard(source);
    }
    function refresh() {
      for (const source of wanted) {
        if (available.current.has(source) || pending.has(source)) continue;
        const photo = new Image();
        pending.set(source, photo);
        photo.onload = () => {
          pending.delete(source);
          if (active && photo.naturalWidth > 0) {
            available.current.add(source);
            setPhotos(new Set(available.current));
          }
        };
        photo.onerror = () => { pending.delete(source); };
        photo.src = source;
      }
    }
    refresh();
    const retry = setInterval(refresh, 30000);
    return () => {
      active = false;
      clearInterval(retry);
      for (const photo of pending.values()) photo.onload = photo.onerror = null;
    };
  }, [sourceKey]);
  return { photos, discard };
}
export function Screensaver({onInteraction,products,layout,preview=false,included=false}:{
  onInteraction:()=>void;products:ShowcaseProduct[];layout?:DisplayLayout;preview?:boolean;included?:boolean
}) {
  const [bonus,setBonus]=useState<Offer>();
  const [offerWindow,setOfferWindow]=useState(true);
  useEffect(()=>{
    if(preview||included){setBonus(undefined);return;}
    let active=true;
    const refresh=async()=>{
      const r=await giftRequest("preview");
      if(active)setBonus(r.state==="preview"&&r.choices?.length?r:undefined);
    };
    void refresh();
    const timer=setInterval(refresh,30000);
    return ()=>{active=false;clearInterval(timer);};
  },[preview,included]);
  // Count from the first available offer, independently of catalogue length,
  // logo/media turns and background refreshes of the same offer.
  const eligible=!preview&&!included&&!!bonus?.choices.some(choice=>!choice.soldOut);
  const showBonus=eligible&&offerWindow;
  useEffect(()=>{
    if(!eligible){setOfferWindow(true);return;}
    let hide:ReturnType<typeof setTimeout>;
    const begin=()=>{
      setOfferWindow(true);
      hide=setTimeout(()=>setOfferWindow(false),OFFER_VISIBLE_MS);
    };
    begin();
    const repeat=setInterval(begin,OFFER_PERIOD_MS);
    return ()=>{clearInterval(repeat);clearTimeout(hide);};
  },[eligible]);
  const [config,setConfig]=useState<Config|null>(null);
  const [position,setPosition]=useState({id:'',mediaTurn:false,mediaIndex:0,cycle:0,logoTurn:false,productsSinceLogo:0});
  useEffect(()=>{
    if(preview)return;
    let active=true;
    const refresh=async()=>{
      try{
        const response=await fetch('/api/local-screensaver',{cache:'no-store'});
        if(!response.ok)return;
        const c=await response.json();
        if(active && Array.isArray(c.images))setConfig(c);
      }catch{/* Keep the current presentation while the local configuration is unavailable. */}
    };
    void refresh();const timer=setInterval(refresh,30000);
    return ()=>{active=false;clearInterval(timer);};
  },[preview]);
  const [now,setNow]=useState(()=>Date.now());
  const expiry=Math.min(...products.map(p=>p.specialUntil).filter((end):end is number=>typeof end==="number" && end>now));
  useEffect(()=>{
    if (!Number.isFinite(expiry)) return;
    const timer=setTimeout(()=>setNow(Date.now()),Math.min(Math.max(0,expiry-Date.now()),2147483647));
    return ()=>clearTimeout(timer);
  },[expiry,now]);
  const candidates = showcaseProducts(products,layout,now,!included);
  const sources = candidates.map(slide => {
    const product = slide.product;
    const source = (preview && product.demoPhoto) || (product.imageId && localProductPhoto(product.imageId));
    return {...slide,source:source || ""};
  });
  const {photos, discard} = useAvailablePhotos(sources.map(slide => slide.source).filter(Boolean));
  // A special keeps its place and its price even while its photo is unavailable.
  const slides = sources.filter(slide => photos.has(slide.source) || (!included && isSpecial(slide.product,now)));
  const found=slides.findIndex(s=>s.product.id===position.id);
  const index=found<0?0:found;
  const slide=slides[index];
  const mediaList=config?.enabled===false?[]:(config?.images||[]);
  const logoTurn = position.logoTurn && slides.length > 0;
  const media=!logoTurn && candidates.length > 0 && position.mediaTurn && mediaList.length?mediaList[position.mediaIndex%mediaList.length]:undefined;
  const video=!!media && (media.mediaType==='video'||/\.(mp4|webm|mov|ogg)$/i.test(media.filename));
  const nextId=slides[(index+1)%Math.max(1,slides.length)]?.product.id;
  const insertMedia=!!mediaList.length && candidates.length > 0 && (!slide || index===slides.length-1);
  function next(){
    setPosition(p=>{
      if (p.cycle !== position.cycle) return p;
      if (logoTurn) return {...p,logoTurn:false,cycle:p.cycle+1};
      const productsSinceLogo = p.productsSinceLogo + (slide && !media ? 1 : 0);
      // Finish the opening group of specials before inserting a logo.
      const moreSpecials=!included && index+1<slides.length && isSpecial(slides[index+1].product,now);
      const showLogo = productsSinceLogo >= 5 && !moreSpecials;
      return {
        id:(media?slides[0]?.product.id:nextId)||'',mediaTurn:!media && insertMedia,
        mediaIndex:p.mediaIndex+(media?1:0),cycle:p.cycle+1,
        logoTurn:showLogo,productsSinceLogo:showLogo?0:productsSinceLogo
      };
    });
  }
  const duration=logoTurn?4:media?Math.max(1,Math.min(120,Number(config?.durationSeconds)||5)):8;
  // Keep the remaining display time when interrupted. Even a custom slide
  // longer than the 33-second gap must eventually yield to the next product.
  const paused=useRef<{key:string;remaining:number}|null>(null);
  const videoPosition=useRef<{cycle:number;src:string;time:number}|null>(null);
  const interrupted=useRef(false);
  useEffect(()=>{
    if(showBonus){interrupted.current=true;return;}
    if(!slide && !insertMedia){interrupted.current=false;return;}
    const key=JSON.stringify([position.cycle,slide?.product.id,media?.id,duration]);
    const delay=interrupted.current && paused.current?.key===key ? paused.current.remaining : duration*1000;
    interrupted.current=false;
    const started=Date.now();
    const timer=setTimeout(next,delay);
    return ()=>{
      clearTimeout(timer);
      paused.current={key,remaining:Math.max(0,delay-Math.max(0,Date.now()-started))};
    };
  },[showBonus,slide?.product.id,slides[0]?.product.id,nextId,insertMedia,media?.id,duration,position.cycle]);
  const action=preview?'Revenir au mode test':'Touchez l’écran pour commencer';
  const product=logoTurn?undefined:slide?.product;
  const special=product && !included && isSpecial(product,now);
  const discount = product && special ? verifiedDiscount(product) : null;
  return <button type="button" className="shaka-showcase" data-theme={showBonus?"brand":logoTurn?'brand':media?'media':slide?.kind||'brand'} onClick={onInteraction} aria-label={action}>
    {showBonus&&bonus?<GiftBanner offer={bonus}/>:media?<div className="showcase-media" key={media.id}>
      {video?<video src={media.url} autoPlay muted playsInline
        onTimeUpdate={e=>{videoPosition.current={cycle:position.cycle,src:media.url,time:e.currentTarget.currentTime};}}
        onLoadedMetadata={e=>{
          const resume=videoPosition.current;
          if(resume?.cycle===position.cycle && resume.src===media.url && resume.time<e.currentTarget.duration)
            e.currentTarget.currentTime=resume.time;
        }} onEnded={next} onError={next}/>:<img src={media.url} alt="" onError={next}/>}
      {(config?.overlayTitle || config?.overlaySubtitle) && <div className="showcase-caption" style={{color:config?.overlayColor}}>{config?.overlayTitle && !/^touchez l.écran pour commencer$/i.test(config.overlayTitle) && <strong>{config.overlayTitle}</strong>}<span>{config?.overlaySubtitle}</span></div>}
    </div>:product?<div className="showcase-slide" key={product.id+'-'+position.cycle}>
      <div className="showcase-copy">
        {!special && <NewProductBadge product={product} allowSpecial={false} className="mb-2" />}
        <span className="showcase-category">{slide.label}</span>
        <strong className="showcase-name">{product.name}</strong>
        <span className="showcase-price" style={special?{color:"#b91c1c"}:undefined}>{included?'Fourni par l’entreprise':money.format(product.price)}{discount && <del aria-label="Prix régulier" style={{marginLeft:"0.6em",fontSize:"0.72em",color:"var(--ink)",fontWeight:500}}>{money.format(discount.regularCents/100)}</del>}</span>
      </div>
      <span className="showcase-art" style={special?{overflow:"visible"}:undefined}>
        {photos.has(slide.source) && <span style={{position:"absolute",inset:0,display:"grid",placeItems:"center",gridTemplate:"minmax(0,1fr) / minmax(0,1fr)",overflow:"hidden",borderRadius:"50%"}}><img className="showcase-photo" src={slide.source} alt={product.name} onError={()=>discard(slide.source)} draggable={false}/></span>}
        {special && <SpecialBadge product={product} large className={photos.has(slide.source)?"absolute right-0 top-0":"scale-150"}/>}
      </span>
    </div>:<div className="showcase-brand"><img src={shaka} alt="Shaka" draggable={false}/></div>}
    {(product||preview) && <span className="showcase-top">{preview?'Aperçu · Mode test':'Shaka'}</span>}
    <span className="showcase-action">{action}<span aria-hidden="true">↗</span></span>
  </button>;
}
