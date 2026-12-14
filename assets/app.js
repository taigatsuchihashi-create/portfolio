function t(t,e,i){return Math.max(t,Math.min(e,i))}var e=class{isRunning=!1;value=0;from=0;to=0;currentTime=0;lerp;duration;easing;onUpdate;advance(e){if(!this.isRunning)return;let i=!1;if(this.duration&&this.easing){this.currentTime+=e;const s=t(0,this.currentTime/this.duration,1);i=s>=1;const o=i?1:this.easing(s);this.value=this.from+(this.to-this.from)*o}else this.lerp?(this.value=function(t,e,i,s){return function(t,e,i){return(1-i)*t+i*e}(t,e,1-Math.exp(-i*s))}(this.value,this.to,60*this.lerp,e),Math.round(this.value)===this.to&&(this.value=this.to,i=!0)):(this.value=this.to,i=!0);i&&this.stop(),this.onUpdate?.(this.value,i)}stop(){this.isRunning=!1}fromTo(t,e,{lerp:i,duration:s,easing:o,onStart:n,onUpdate:r}){this.from=this.value=t,this.to=e,this.lerp=i,this.duration=s,this.easing=o,this.currentTime=0,this.isRunning=!0,n?.(),this.onUpdate=r}};var i=class{constructor(t,e,{autoResize:i=!0,debounce:s=250}={}){this.wrapper=t,this.content=e,i&&(this.debouncedResize=function(t,e){let i;return function(...s){let o=this;clearTimeout(i),i=setTimeout((()=>{i=void 0,t.apply(o,s)}),e)}}(this.resize,s),this.wrapper instanceof Window?window.addEventListener("resize",this.debouncedResize,!1):(this.wrapperResizeObserver=new ResizeObserver(this.debouncedResize),this.wrapperResizeObserver.observe(this.wrapper)),this.contentResizeObserver=new ResizeObserver(this.debouncedResize),this.contentResizeObserver.observe(this.content)),this.resize()}width=0;height=0;scrollHeight=0;scrollWidth=0;debouncedResize;wrapperResizeObserver;contentResizeObserver;destroy(){this.wrapperResizeObserver?.disconnect(),this.contentResizeObserver?.disconnect(),this.wrapper===window&&this.debouncedResize&&window.removeEventListener("resize",this.debouncedResize,!1)}resize=()=>{this.onWrapperResize(),this.onContentResize()};onWrapperResize=()=>{this.wrapper instanceof Window?(this.width=window.innerWidth,this.height=window.innerHeight):(this.width=this.wrapper.clientWidth,this.height=this.wrapper.clientHeight)};onContentResize=()=>{this.wrapper instanceof Window?(this.scrollHeight=this.content.scrollHeight,this.scrollWidth=this.content.scrollWidth):(this.scrollHeight=this.wrapper.scrollHeight,this.scrollWidth=this.wrapper.scrollWidth)};get limit(){return{x:this.scrollWidth-this.width,y:this.scrollHeight-this.height}}},s=class{events={};emit(t,...e){let i=this.events[t]||[];for(let t=0,s=i.length;t<s;t++)i[t]?.(...e)}on(t,e){return this.events[t]?.push(e)||(this.events[t]=[e]),()=>{this.events[t]=this.events[t]?.filter((t=>e!==t))}}off(t,e){this.events[t]=this.events[t]?.filter((t=>e!==t))}destroy(){this.events={}}},o=100/6,n={passive:!1},r=class{constructor(t,e={wheelMultiplier:1,touchMultiplier:1}){this.element=t,this.options=e,window.addEventListener("resize",this.onWindowResize,!1),this.onWindowResize(),this.element.addEventListener("wheel",this.onWheel,n),this.element.addEventListener("touchstart",this.onTouchStart,n),this.element.addEventListener("touchmove",this.onTouchMove,n),this.element.addEventListener("touchend",this.onTouchEnd,n)}touchStart={x:0,y:0};lastDelta={x:0,y:0};window={width:0,height:0};emitter=new s;on(t,e){return this.emitter.on(t,e)}destroy(){this.emitter.destroy(),window.removeEventListener("resize",this.onWindowResize,!1),this.element.removeEventListener("wheel",this.onWheel,n),this.element.removeEventListener("touchstart",this.onTouchStart,n),this.element.removeEventListener("touchmove",this.onTouchMove,n),this.element.removeEventListener("touchend",this.onTouchEnd,n)}onTouchStart=t=>{const{clientX:e,clientY:i}=t.targetTouches?t.targetTouches[0]:t;this.touchStart.x=e,this.touchStart.y=i,this.lastDelta={x:0,y:0},this.emitter.emit("scroll",{deltaX:0,deltaY:0,event:t})};onTouchMove=t=>{const{clientX:e,clientY:i}=t.targetTouches?t.targetTouches[0]:t,s=-(e-this.touchStart.x)*this.options.touchMultiplier,o=-(i-this.touchStart.y)*this.options.touchMultiplier;this.touchStart.x=e,this.touchStart.y=i,this.lastDelta={x:s,y:o},this.emitter.emit("scroll",{deltaX:s,deltaY:o,event:t})};onTouchEnd=t=>{this.emitter.emit("scroll",{deltaX:this.lastDelta.x,deltaY:this.lastDelta.y,event:t})};onWheel=t=>{let{deltaX:e,deltaY:i,deltaMode:s}=t;e*=1===s?o:2===s?this.window.width:1,i*=1===s?o:2===s?this.window.height:1,e*=this.options.wheelMultiplier,i*=this.options.wheelMultiplier,this.emitter.emit("scroll",{deltaX:e,deltaY:i,event:t})};onWindowResize=()=>{this.window={width:window.innerWidth,height:window.innerHeight}}},l=t=>Math.min(1,1.001-Math.pow(2,-10*t)),Lenis=class{_isScrolling=!1;_isStopped=!1;_isLocked=!1;_preventNextNativeScrollEvent=!1;_resetVelocityTimeout=null;__rafID=null;isTouching;time=0;userData={};lastVelocity=0;velocity=0;direction=0;options;targetScroll;animatedScroll;animate=new e;emitter=new s;dimensions;virtualScroll;constructor({wrapper:t=window,content:e=document.documentElement,eventsTarget:s=t,smoothWheel:o=!0,syncTouch:n=!1,syncTouchLerp:h=.075,touchInertiaExponent:a=1.7,duration:c,easing:p,lerp:d=.1,infinite:u=!1,orientation:m="vertical",gestureOrientation:v=("horizontal"===m?"both":"vertical"),touchMultiplier:g=1,wheelMultiplier:S=1,autoResize:w=!0,prevent:f,virtualScroll:y,overscroll:E=!0,autoRaf:T=!1,anchors:b=!1,autoToggle:z=!1,allowNestedScroll:_=!1,__experimental__naiveDimensions:L=!1}={}){window.lenisVersion="1.3.11",t&&t!==document.documentElement||(t=window),"number"==typeof c&&"function"!=typeof p?p=l:"function"==typeof p&&"number"!=typeof c&&(c=1),this.options={wrapper:t,content:e,eventsTarget:s,smoothWheel:o,syncTouch:n,syncTouchLerp:h,touchInertiaExponent:a,duration:c,easing:p,lerp:d,infinite:u,gestureOrientation:v,orientation:m,touchMultiplier:g,wheelMultiplier:S,autoResize:w,prevent:f,virtualScroll:y,overscroll:E,autoRaf:T,anchors:b,autoToggle:z,allowNestedScroll:_,__experimental__naiveDimensions:L},this.dimensions=new i(t,e,{autoResize:w}),this.updateClassName(),this.targetScroll=this.animatedScroll=this.actualScroll,this.options.wrapper.addEventListener("scroll",this.onNativeScroll,!1),this.options.wrapper.addEventListener("scrollend",this.onScrollEnd,{capture:!0}),this.options.anchors&&this.options.wrapper===window&&this.options.wrapper.addEventListener("click",this.onClick,!1),this.options.wrapper.addEventListener("pointerdown",this.onPointerDown,!1),this.virtualScroll=new r(s,{touchMultiplier:g,wheelMultiplier:S}),this.virtualScroll.on("scroll",this.onVirtualScroll),this.options.autoToggle&&this.rootElement.addEventListener("transitionend",this.onTransitionEnd,{passive:!0}),this.options.autoRaf&&(this.__rafID=requestAnimationFrame(this.raf))}destroy(){this.emitter.destroy(),this.options.wrapper.removeEventListener("scroll",this.onNativeScroll,!1),this.options.wrapper.removeEventListener("scrollend",this.onScrollEnd,{capture:!0}),this.options.wrapper.removeEventListener("pointerdown",this.onPointerDown,!1),this.options.anchors&&this.options.wrapper===window&&this.options.wrapper.removeEventListener("click",this.onClick,!1),this.virtualScroll.destroy(),this.dimensions.destroy(),this.cleanUpClassName(),this.__rafID&&cancelAnimationFrame(this.__rafID)}on(t,e){return this.emitter.on(t,e)}off(t,e){return this.emitter.off(t,e)}onScrollEnd=t=>{t instanceof CustomEvent||"smooth"!==this.isScrolling&&!1!==this.isScrolling||t.stopPropagation()};dispatchScrollendEvent=()=>{this.options.wrapper.dispatchEvent(new CustomEvent("scrollend",{bubbles:this.options.wrapper===window,detail:{lenisScrollEnd:!0}}))};onTransitionEnd=t=>{if(t.propertyName.includes("overflow")){const t=this.isHorizontal?"overflow-x":"overflow-y",e=getComputedStyle(this.rootElement)[t];["hidden","clip"].includes(e)?this.internalStop():this.internalStart()}};setScroll(t){this.isHorizontal?this.options.wrapper.scrollTo({left:t,behavior:"instant"}):this.options.wrapper.scrollTo({top:t,behavior:"instant"})}onClick=t=>{const e=t.composedPath().find((t=>t instanceof HTMLAnchorElement&&(t.getAttribute("href")?.startsWith("#")||t.getAttribute("href")?.startsWith("/#")||t.getAttribute("href")?.startsWith("./#"))));if(e){const t=e.getAttribute("href");if(t){const e="object"==typeof this.options.anchors&&this.options.anchors?this.options.anchors:void 0;let i=`#${t.split("#")[1]}`;["#","/#","./#","#top","/#top","./#top"].includes(t)&&(i=0),this.scrollTo(i,e)}}};onPointerDown=t=>{1===t.button&&this.reset()};onVirtualScroll=t=>{if("function"==typeof this.options.virtualScroll&&!1===this.options.virtualScroll(t))return;const{deltaX:e,deltaY:i,event:s}=t;if(this.emitter.emit("virtual-scroll",{deltaX:e,deltaY:i,event:s}),s.ctrlKey)return;if(s.lenisStopPropagation)return;const o=s.type.includes("touch"),n=s.type.includes("wheel");this.isTouching="touchstart"===s.type||"touchmove"===s.type;const r=0===e&&0===i;if(this.options.syncTouch&&o&&"touchstart"===s.type&&r&&!this.isStopped&&!this.isLocked)return void this.reset();const l="vertical"===this.options.gestureOrientation&&0===i||"horizontal"===this.options.gestureOrientation&&0===e;if(r||l)return;let h=s.composedPath();h=h.slice(0,h.indexOf(this.rootElement));const a=this.options.prevent;if(h.find((t=>t instanceof HTMLElement&&("function"==typeof a&&a?.(t)||t.hasAttribute?.("data-lenis-prevent")||o&&t.hasAttribute?.("data-lenis-prevent-touch")||n&&t.hasAttribute?.("data-lenis-prevent-wheel")||this.options.allowNestedScroll&&this.checkNestedScroll(t,{deltaX:e,deltaY:i})))))return;if(this.isStopped||this.isLocked)return void(s.cancelable&&s.preventDefault());if(!(this.options.syncTouch&&o||this.options.smoothWheel&&n))return this.isScrolling="native",this.animate.stop(),void(s.lenisStopPropagation=!0);let c=i;"both"===this.options.gestureOrientation?c=Math.abs(i)>Math.abs(e)?i:e:"horizontal"===this.options.gestureOrientation&&(c=e),(!this.options.overscroll||this.options.infinite||this.options.wrapper!==window&&this.limit>0&&(this.animatedScroll>0&&this.animatedScroll<this.limit||0===this.animatedScroll&&i>0||this.animatedScroll===this.limit&&i<0))&&(s.lenisStopPropagation=!0),s.cancelable&&s.preventDefault();const p=o&&this.options.syncTouch,d=o&&"touchend"===s.type;d&&(c=Math.sign(this.velocity)*Math.pow(Math.abs(this.velocity),this.options.touchInertiaExponent)),this.scrollTo(this.targetScroll+c,{programmatic:!1,...p?{lerp:d?this.options.syncTouchLerp:1}:{lerp:this.options.lerp,duration:this.options.duration,easing:this.options.easing}})};resize(){this.dimensions.resize(),this.animatedScroll=this.targetScroll=this.actualScroll,this.emit()}emit(){this.emitter.emit("scroll",this)}onNativeScroll=()=>{if(null!==this._resetVelocityTimeout&&(clearTimeout(this._resetVelocityTimeout),this._resetVelocityTimeout=null),this._preventNextNativeScrollEvent)this._preventNextNativeScrollEvent=!1;else if(!1===this.isScrolling||"native"===this.isScrolling){const t=this.animatedScroll;this.animatedScroll=this.targetScroll=this.actualScroll,this.lastVelocity=this.velocity,this.velocity=this.animatedScroll-t,this.direction=Math.sign(this.animatedScroll-t),this.isStopped||(this.isScrolling="native"),this.emit(),0!==this.velocity&&(this._resetVelocityTimeout=setTimeout((()=>{this.lastVelocity=this.velocity,this.velocity=0,this.isScrolling=!1,this.emit()}),400))}};reset(){this.isLocked=!1,this.isScrolling=!1,this.animatedScroll=this.targetScroll=this.actualScroll,this.lastVelocity=this.velocity=0,this.animate.stop()}start(){this.isStopped&&(this.options.autoToggle?this.rootElement.style.removeProperty("overflow"):this.internalStart())}internalStart(){this.isStopped&&(this.reset(),this.isStopped=!1,this.emit())}stop(){this.isStopped||(this.options.autoToggle?this.rootElement.style.setProperty("overflow","clip"):this.internalStop())}internalStop(){this.isStopped||(this.reset(),this.isStopped=!0,this.emit())}raf=t=>{const e=t-(this.time||t);this.time=t,this.animate.advance(.001*e),this.options.autoRaf&&(this.__rafID=requestAnimationFrame(this.raf))};scrollTo(e,{offset:i=0,immediate:s=!1,lock:o=!1,duration:n=this.options.duration,easing:r=this.options.easing,lerp:h=this.options.lerp,onStart:a,onComplete:c,force:p=!1,programmatic:d=!0,userData:u}={}){if(!this.isStopped&&!this.isLocked||p){if("string"==typeof e&&["top","left","start"].includes(e))e=0;else if("string"==typeof e&&["bottom","right","end"].includes(e))e=this.limit;else{let t;if("string"==typeof e?t=document.querySelector(e):e instanceof HTMLElement&&e?.nodeType&&(t=e),t){if(this.options.wrapper!==window){const t=this.rootElement.getBoundingClientRect();i-=this.isHorizontal?t.left:t.top}const s=t.getBoundingClientRect();e=(this.isHorizontal?s.left:s.top)+this.animatedScroll}}if("number"==typeof e){if(e+=i,e=Math.round(e),this.options.infinite){if(d){this.targetScroll=this.animatedScroll=this.scroll;const t=e-this.animatedScroll;t>this.limit/2?e-=this.limit:t<-this.limit/2&&(e+=this.limit)}}else e=t(0,e,this.limit);if(e===this.targetScroll)return a?.(this),void c?.(this);if(this.userData=u??{},s)return this.animatedScroll=this.targetScroll=e,this.setScroll(this.scroll),this.reset(),this.preventNextNativeScrollEvent(),this.emit(),c?.(this),this.userData={},void requestAnimationFrame((()=>{this.dispatchScrollendEvent()}));d||(this.targetScroll=e),"number"==typeof n&&"function"!=typeof r?r=l:"function"==typeof r&&"number"!=typeof n&&(n=1),this.animate.fromTo(this.animatedScroll,e,{duration:n,easing:r,lerp:h,onStart:()=>{o&&(this.isLocked=!0),this.isScrolling="smooth",a?.(this)},onUpdate:(t,e)=>{this.isScrolling="smooth",this.lastVelocity=this.velocity,this.velocity=t-this.animatedScroll,this.direction=Math.sign(this.velocity),this.animatedScroll=t,this.setScroll(this.scroll),d&&(this.targetScroll=t),e||this.emit(),e&&(this.reset(),this.emit(),c?.(this),this.userData={},requestAnimationFrame((()=>{this.dispatchScrollendEvent()})),this.preventNextNativeScrollEvent())}})}}}preventNextNativeScrollEvent(){this._preventNextNativeScrollEvent=!0,requestAnimationFrame((()=>{this._preventNextNativeScrollEvent=!1}))}checkNestedScroll(t,{deltaX:e,deltaY:i}){const s=Date.now(),o=t._lenis??={};let n,r,l,h,a,c,p,d;const u=this.options.gestureOrientation;if(s-(o.time??0)>2e3){o.time=Date.now();const e=window.getComputedStyle(t);o.computedStyle=e;const i=e.overflowX,s=e.overflowY;if(n=["auto","overlay","scroll"].includes(i),r=["auto","overlay","scroll"].includes(s),o.hasOverflowX=n,o.hasOverflowY=r,!n&&!r)return!1;if("vertical"===u&&!r)return!1;if("horizontal"===u&&!n)return!1;a=t.scrollWidth,c=t.scrollHeight,p=t.clientWidth,d=t.clientHeight,l=a>p,h=c>d,o.isScrollableX=l,o.isScrollableY=h,o.scrollWidth=a,o.scrollHeight=c,o.clientWidth=p,o.clientHeight=d}else l=o.isScrollableX,h=o.isScrollableY,n=o.hasOverflowX,r=o.hasOverflowY,a=o.scrollWidth,c=o.scrollHeight,p=o.clientWidth,d=o.clientHeight;if(!n&&!r||!l&&!h)return!1;if(!("vertical"!==u||r&&h))return!1;if(!("horizontal"!==u||n&&l))return!1;let m,v,g,S,w,f;if("horizontal"===u)m="x";else if("vertical"===u)m="y";else{0!==e&&n&&l&&(m="x"),0!==i&&r&&h&&(m="y")}if(!m)return!1;if("x"===m)v=t.scrollLeft,g=a-p,S=e,w=n,f=l;else{if("y"!==m)return!1;v=t.scrollTop,g=c-d,S=i,w=r,f=h}return(S>0?v<g:v>0)&&w&&f}get rootElement(){return this.options.wrapper===window?document.documentElement:this.options.wrapper}get limit(){return this.options.__experimental__naiveDimensions?this.isHorizontal?this.rootElement.scrollWidth-this.rootElement.clientWidth:this.rootElement.scrollHeight-this.rootElement.clientHeight:this.dimensions.limit[this.isHorizontal?"x":"y"]}get isHorizontal(){return"horizontal"===this.options.orientation}get actualScroll(){const t=this.options.wrapper;return this.isHorizontal?t.scrollX??t.scrollLeft:t.scrollY??t.scrollTop}get scroll(){return this.options.infinite?(t=this.animatedScroll,e=this.limit,(t%e+e)%e):this.animatedScroll;var t,e}get progress(){return 0===this.limit?1:this.scroll/this.limit}get isScrolling(){return this._isScrolling}set isScrolling(t){this._isScrolling!==t&&(this._isScrolling=t,this.updateClassName())}get isStopped(){return this._isStopped}set isStopped(t){this._isStopped!==t&&(this._isStopped=t,this.updateClassName())}get isLocked(){return this._isLocked}set isLocked(t){this._isLocked!==t&&(this._isLocked=t,this.updateClassName())}get isSmooth(){return"smooth"===this.isScrolling}get className(){let t="lenis";return this.options.autoToggle&&(t+=" lenis-autoToggle"),this.isStopped&&(t+=" lenis-stopped"),this.isLocked&&(t+=" lenis-locked"),this.isScrolling&&(t+=" lenis-scrolling"),"smooth"===this.isScrolling&&(t+=" lenis-smooth"),t}updateClassName(){this.cleanUpClassName(),this.rootElement.className=`${this.rootElement.className} ${this.className}`.trim()}cleanUpClassName(){this.rootElement.className=this.rootElement.className.replace(/lenis(-\w+)?/g,"").trim()}};globalThis.Lenis=Lenis,globalThis.Lenis.prototype=Lenis.prototype;//# sourceMappingURL=lenis.min.js.map;
window.SECTION_GLYPHS={"about": "M900 888Q794 866 683 850Q572 834 488 749L487 742L480 738Q435 691 400 637Q366 582 316 545L300 547L292 541L286 531L258 597H253Q240 626 225 653Q210 680 195 709L179 724L161 757L152 765H147L141 774H137L133 782L120 786L89 811L65 816L52 809L50 795L78 757L87 747H91L120 711H123L149 663L156 659Q181 597 203 533Q225 470 240 403Q234 397 230 386Q227 376 225 367L227 360L225 351L240 339L266 267L260 231L271 229L273 214H276L282 192L300 187Q308 171 311 152Q314 133 314 112L342 128Q348 143 355 161Q361 178 361 199L400 210L402 216L411 224V233L405 253L395 258Q390 271 384 286Q379 301 381 320L385 332L381 335L376 356L372 347H364L342 372H337L335 385H332L324 420Q335 428 333 441Q332 454 337 465Q374 483 406 514Q437 545 465 578V582H469V588L478 593L526 651L546 671V676L559 678V684Q649 747 753 779Q858 811 950 869H945V873H939V881H943V883H939L915 881V888H910L903 885Z", "works": "M610 950 609 948 659 900 658 888 613 885 610 887 552 879 530 882 524 880V877L504 879L493 881L483 880L466 885L455 881V884H451L440 881V886H435V881L418 882L375 893V898H377L347 900L348 906Q313 909 281 921Q249 933 219 943L206 938L188 922L185 911L176 904L158 895V891H165V886L157 871H163V869V871H169L172 858Q183 859 192 855Q201 852 214 849L236 850Q242 842 253 844Q264 847 273 840Q278 822 283 803Q288 785 284 765Q264 721 232 681Q200 641 204 584H215L270 611L273 620L286 626Q316 662 341 699Q365 736 361 785L345 823L357 822Q397 815 437 811Q477 808 520 806L743 812L751 808L759 812V803L785 796L800 801L811 795L819 800V805L895 819V826L906 824V827L918 833L922 844L898 855L887 865L888 871L863 879V886H849L834 885L832 887L829 885L797 888V881L780 879L771 882L754 880L752 888Q730 890 710 895Q690 901 671 907V912L662 913V919Q650 928 637 937Q624 946 610 950ZM434 762 429 749 423 751 422 746H416V739L402 737L395 710L397 698L394 684Q400 640 399 595Q398 551 396 508Q395 464 376 429Q358 394 333 364L328 360L327 355L347 348V345H358Q389 353 418 366Q448 380 471 408Q481 418 480 433Q480 448 481 461Q477 478 472 497Q466 515 469 535L475 534L507 526V524H510L518 526L522 518L558 515Q576 524 594 525Q613 525 630 530L636 544L619 547V554L623 558L592 577L593 588L547 590L504 584L461 611L455 711L461 739H459L458 748L443 755L440 762ZM78 639Q120 499 183 361Q246 222 306 86V97H302L304 103L312 102Q317 93 322 83Q327 73 327 59H321V50H329L333 59L329 67L345 75Q344 66 352 64Q359 61 364 60V71H373L390 67L445 93V96H443L444 104H446V118H444L445 132L508 184V190L538 211L541 220Q592 261 648 289Q705 317 759 354V359Q770 363 781 372Q791 381 800 390L803 401L818 406L823 423L832 426L833 432L839 430H837L819 426V443L833 451H828L796 427Q737 390 675 360Q613 329 550 299V293Q530 285 514 272Q498 258 478 245L475 237H470L410 181H396L382 210L379 201H373L371 210L363 214L360 222L317 264L286 304L279 306L231 377L221 389H215L203 416H197L178 450H172L169 459H163L148 494H144L140 507L135 508V517H129Q120 549 107 579Q94 609 78 639Z", "tools": "M317 925 311 923 300 904 281 903 271 906V909H269L258 906L237 912Q203 876 183 830Q162 784 161 731L169 724V721H174L194 730L247 680L257 669L296 620H301Q318 588 332 558Q345 529 353 492L345 493Q325 502 301 509Q278 516 255 519L242 517V502L245 491H237L183 513L181 517H175Q173 506 164 495Q155 484 155 471L160 459L177 440Q187 442 195 434Q202 427 210 421L213 415L229 406L231 411L216 418V422L206 437L213 436Q233 427 254 423Q274 420 293 413L301 414L359 379L360 371Q356 363 348 355Q341 348 344 335L363 274L392 262L453 274L455 281Q443 292 439 307Q435 323 437 341H442L471 368L479 367L540 343L542 327L534 323Q555 324 572 312Q588 300 609 301Q635 315 663 324Q690 333 715 348L708 352V360L696 367L694 372L652 373L651 383Q619 389 592 395Q564 400 544 416Q588 491 660 535Q731 580 802 612L885 648V653Q900 656 914 660Q928 665 941 673L943 677L949 676L931 677L932 683L950 689L921 685L919 688L903 684L902 681L853 676V681L862 687L865 716Q866 727 860 734Q854 740 849 748L833 753V761H852V763L842 774L825 791L810 795V801Q791 815 766 820Q742 825 718 830L682 825L679 794L680 781L674 774L681 770Q679 760 683 754Q687 747 691 739Q707 734 722 728Q737 722 746 705L748 697Q728 691 704 688Q680 685 655 685L648 689L618 675L613 665Q636 656 660 649Q684 642 710 641V633H699L687 626L650 606L643 598L606 580V576Q592 568 576 555Q561 542 548 530Q529 508 513 484Q497 460 484 435H479L412 463L392 508H387Q377 542 359 572Q341 601 326 632L312 651L318 650L319 656H324L347 645V652H351L352 658Q391 664 428 667Q466 671 498 695Q508 703 510 713Q511 723 513 736L478 789L451 808V814L421 850H416V861L410 866L403 882L395 886V890Q377 900 363 909Q348 919 327 919ZM594 885 584 878Q577 862 566 849Q555 837 555 822V760Q552 734 552 706Q552 677 544 652L546 651L558 659V653L556 649H562L603 681Q617 708 625 739Q634 769 636 802L634 810H640L643 847Q635 849 636 856Q636 862 636 870L609 874L595 864ZM280 817V815L289 792L297 791L298 803L296 813L302 811Q323 808 340 800Q357 792 372 776Q376 766 384 756Q392 746 391 734H383Q358 740 334 747Q310 754 286 766L274 718L282 714L281 702L273 703V700L274 689L270 690L225 724L223 729L203 744L211 748V754L216 753L226 771L240 775L263 808L278 821ZM142 402Q114 357 89 311Q64 265 50 215L68 224V219L61 214H65L113 249V254L142 276Q161 296 177 317Q192 339 198 364L195 374L205 392H197L186 388L168 391V389L155 387L150 399ZM232 390Q222 379 215 363Q209 347 207 328L211 306L208 300L213 284Q222 272 233 268Q245 264 257 264L288 191H280L190 227V232H184Q182 222 182 208Q182 194 175 185L182 181Q182 170 184 162Q186 153 194 145Q209 142 223 133Q237 124 249 116L263 138H277L297 130L306 115L335 111L356 120V124H368L385 136L392 144L397 167H399V171L366 235H372L383 224V227Q374 246 360 262Q347 279 334 294L317 312H312L313 325L300 332V339L260 377H241Q242 383 240 387Q238 390 232 390ZM522 319Q491 274 489 218Q486 161 474 106H482L481 102H483L494 108Q525 150 542 192Q560 234 571 281L568 302L548 311L533 304L527 317L524 315ZM621 249V246L610 223L611 208H615V200L611 184Q613 174 620 165Q626 155 636 147L661 128Q640 126 619 122Q597 118 580 105L576 98Q604 87 635 83Q666 79 700 77L711 79L726 75L782 100L784 107H789L792 124L786 146H781L776 160L768 162V167L755 174Q755 178 750 178Q745 178 739 178Q738 186 734 194Q730 202 734 213L724 224Q702 235 676 241Q650 247 621 249Z", "analysis": "M751 950Q724 880 722 800Q719 721 713 642L715 637Q712 574 710 508Q709 442 695 384L675 380L587 417Q586 476 567 528Q548 580 524 630H518Q511 653 499 676Q486 698 465 719L457 720L450 695L460 693Q484 622 492 546Q500 469 506 391Q500 379 500 362Q500 346 493 333H488L467 344V340L483 318L477 307H480L488 311V307H490V305L520 264Q541 228 561 188Q580 147 596 108L591 107V104L602 93H610L612 85H627V79L650 75Q668 81 683 89Q698 96 712 103V113L710 121L687 134L645 176H641V181H635L620 201L584 226L580 232H576V238L566 248H561L548 269Q535 273 528 283Q522 293 511 303V311L550 329L587 306L600 332L596 348H602Q671 319 744 293Q816 268 887 248L942 270H940V278H942V280Q908 303 872 311Q836 319 803 339L799 349H794V354H789V359L791 382L789 397L791 407L785 444L788 465L782 560L786 573L782 580L785 626Q780 689 770 751Q761 812 760 875L762 882L760 897L763 942ZM282 839 273 833Q254 805 239 776Q225 747 230 709L232 679L230 671H232L243 676Q251 669 250 658Q249 646 249 636L247 626L249 605H242Q229 628 216 650Q203 672 187 695L180 701L159 738L146 739Q133 722 121 706Q109 689 109 667L120 651H126Q152 583 172 511Q192 439 205 365H198L127 399Q110 384 91 369Q72 353 58 332H68V328H66H81L91 330Q132 319 169 301Q206 282 246 263L259 243L261 138L244 50L257 58V50L277 66L290 79V84H295L319 112Q332 133 332 157Q331 180 333 203L327 238L330 246L382 262L386 272L370 282L366 290L333 307L331 312L319 314Q307 355 302 397Q296 439 293 482H297L327 451H331L359 414L366 412L398 371H403L413 357V362L386 404H380Q349 459 311 511Q273 562 282 634Q286 682 294 728Q303 773 310 822L302 831ZM215 574Q228 562 239 548Q251 534 249 517L239 515L205 576H212Z", "approach": "M696 893Q558 883 434 826Q311 768 172 756L145 760L138 750L127 731L116 722L114 707L120 696H126V690L148 686L165 691L178 685L188 687Q200 683 208 679Q216 674 225 666Q231 658 232 646Q234 634 234 623Q214 590 190 557Q165 524 157 486L148 484Q131 492 113 496Q94 499 74 498Q66 491 59 486Q52 480 50 473V466H51L72 474Q95 463 117 449Q138 435 160 419Q163 412 164 406Q165 400 168 393L177 391L182 383L218 380Q231 388 246 392Q260 397 278 399L282 407L298 411V414L278 416L271 428Q266 432 263 435Q259 438 253 435V439L241 446Q228 459 222 475Q216 490 215 512L243 545L254 559L271 588H275Q284 599 287 611Q290 623 289 638Q287 652 284 666Q281 680 268 688L250 699L237 700V705Q408 772 586 816Q763 860 950 867Q893 885 829 888Q764 891 702 894L700 892ZM663 770 642 759V755L636 750L619 724L603 722Q569 725 540 730Q510 736 474 733Q474 728 470 725Q467 721 463 723L458 729H455L431 719L419 706V702L412 701L398 681V672Q407 644 410 614Q412 584 416 554L410 512L388 485L424 486Q448 491 470 503Q492 516 515 526Q527 523 542 521Q556 518 571 518Q577 521 586 522Q595 523 597 532L583 538L573 549L524 552L517 548L508 551L500 548Q491 557 491 569Q490 582 489 596L502 597L522 591L525 584L545 583V578L568 576Q577 584 589 587Q600 589 612 591V603L590 605L587 614L573 616L569 624Q550 635 536 652Q522 669 509 683L498 705L517 706Q538 700 562 700Q586 700 610 701Q612 685 620 672Q628 659 626 643L608 515L587 497L581 474L568 473V478Q560 478 552 481Q544 485 537 487L535 492L502 494L497 493L480 448Q499 443 521 436Q542 429 560 417V412Q575 404 591 396Q607 388 623 387L645 392L652 391Q673 403 694 415Q715 427 736 436V438L732 446H725L723 453H716L705 532L706 556L703 568L705 582L703 590L704 605L702 609L706 667L704 669L706 752L704 756L672 763L670 767ZM487 657Q491 648 496 640Q501 633 501 622L484 616L481 650L485 658ZM440 441V436Q457 420 470 403Q482 386 492 366L487 356L480 352L524 348Q538 350 550 356Q562 362 575 370L576 381L552 388V392Q522 395 495 412Q467 429 440 441ZM325 384 306 372 266 328 267 312 299 308Q304 313 309 315Q314 316 321 316Q353 312 385 301Q416 291 443 274V269Q452 262 461 259Q470 256 480 256Q496 261 508 271Q520 280 536 281Q573 271 614 266Q655 260 691 252L702 246L702 243H704L712 247L728 244Q746 255 763 263Q781 270 800 277L802 287L810 289V297L785 298L779 313L753 312L678 305Q661 307 646 314Q631 321 612 325L610 322V319L617 307L598 306Q581 311 566 320Q550 329 527 324L512 321L412 351V356Q392 372 370 376Q348 381 325 384ZM527 258V256L560 225H565Q583 200 600 174Q616 148 622 118L603 111L604 108L651 106L699 130V134L705 139L719 163Q704 173 689 177Q674 180 658 182L655 189Q637 195 622 205Q607 215 588 221L585 226L565 236V241Q555 247 546 252Q537 256 527 258ZM232 244Q226 236 219 235Q211 234 205 232L203 224L192 222L181 211L182 207L175 204V199H171L139 144L144 142Q182 151 216 167Q251 183 280 209L285 231L261 232V227L251 226L248 241ZM407 241 380 227 378 215H373L374 211H370Q365 197 358 182Q351 166 350 150L359 136L367 137L408 170L425 166V171L418 192L431 207L433 220L445 228L443 229L430 227L425 229L417 224L415 228H410V237L413 239Z", "contact": "M186 934V928H180V926Q158 924 138 909Q118 895 97 887Q87 848 75 810Q63 773 50 734L66 747V751L113 786L152 686L171 684L178 686V678H184L207 684L225 639H230Q236 668 238 696Q240 723 249 749H238Q217 749 201 740Q184 730 167 717L165 708H158Q160 723 156 737Q152 751 147 764Q139 812 161 847Q184 882 193 921H197V928L188 932V934ZM613 905V900L605 885L590 882L583 885L570 864H572V855Q564 838 556 821Q548 803 538 788L527 786L478 840Q467 842 460 849Q452 855 441 853V848Q460 827 478 804Q496 780 512 754V736L501 712L491 710L483 723H478L452 760Q443 762 439 770Q434 777 423 775L415 734Q436 697 455 660Q475 624 488 585H483L462 608L441 618V616L467 579H473Q493 546 514 513Q535 480 546 443H540Q509 454 474 461Q439 467 410 488Q397 475 396 458Q395 441 391 426Q454 410 508 371Q561 332 613 288L616 279L624 277L626 262H609L583 266L572 264L527 266L512 253Q551 236 595 228Q639 220 686 220L689 178L682 175Q663 184 643 185Q624 186 603 186Q583 184 561 181Q540 178 525 165L522 158Q566 152 611 142Q655 132 702 134Q728 139 753 149Q777 160 801 175V180Q788 199 779 220Q770 240 764 264H760L754 283L730 316H725L717 329L712 337H708L704 350H712L728 345V339L736 337V339L757 342V337H767Q780 350 798 354Q816 358 833 365L835 376L833 387H827V391L801 395L793 391Q747 397 702 405Q658 413 618 428L626 441L611 470L590 493H585L583 501L557 517V525L574 546L557 579H561Q570 572 578 568Q587 564 600 564Q609 566 617 566Q626 566 634 574V600Q613 645 591 688Q570 730 543 773Q553 788 569 801Q585 814 600 825H609L616 822Q637 780 646 733Q655 686 658 637L650 618L639 616V613H642V605L655 600L658 561L642 546Q621 543 604 537Q587 530 570 525V520H587Q618 525 650 529Q682 533 708 548L717 525L730 509L747 470L741 467L751 465Q754 457 759 457Q764 457 773 457L825 480L827 488L835 491V504L807 527L786 538L783 543Q764 548 750 560Q736 572 721 579L710 650L754 691V697L767 702L799 734L809 743V749Q842 767 877 787Q911 807 945 827L950 848L945 864H934Q887 848 843 827Q799 807 757 777L754 770L741 762L697 708Q684 757 659 802Q634 848 624 900ZM527 734V728Q543 699 557 668Q570 637 577 603H574L543 621L538 632L520 650Q514 663 509 673Q504 684 507 699L520 734ZM314 668Q309 663 302 661Q296 660 288 660L283 652H272L240 618V613L272 608Q290 611 304 617Q318 624 335 632L337 645L327 660L318 663L316 668ZM134 574 115 559 110 514 134 491 173 457H178L188 434H184Q167 447 151 453Q134 460 115 467L105 480H95Q87 465 82 449Q76 434 74 417L79 397L102 384V378H108L110 371H118L121 361L132 352L134 345L141 342Q173 296 199 245Q225 193 230 136L214 82L217 74L214 66H217Q233 87 256 108Q279 128 292 152V180Q283 210 266 237Q249 264 230 290H225L165 374H173L207 355V350L217 348V345Q243 326 270 308Q296 290 316 266H337L365 277L368 296L355 301L337 326L329 329L322 342L314 345L298 368Q272 391 254 419Q236 447 217 475H223L266 449L272 428L285 426Q301 430 316 436Q332 441 345 449L350 467H348V475L318 486V491H309L301 473L277 462L238 507H233L227 517L217 527L180 559ZM551 387 637 363V352L618 339L658 326L665 298H660Q645 305 629 314Q613 322 598 332L583 345H577V350L520 387L517 391H514V397H522Z", "yu": "M376 950Q334 946 298 932Q262 917 235 884Q196 828 164 768Q132 708 90 654H93L113 671V675L146 704Q176 742 199 782Q223 822 251 861Q284 884 320 893Q356 903 398 900Q502 888 609 882Q716 875 808 824Q841 787 870 743Q899 700 907 650L910 671Q904 698 898 724Q893 750 893 781H887L885 806H879Q882 816 878 823Q874 830 871 839H862L858 861L852 872L838 886L829 888L827 894H821V900Q716 933 602 938Q489 942 376 950ZM364 737 320 714 318 706 262 681Q254 671 253 658Q251 646 251 631Q276 549 334 478Q392 406 392 313H386L356 327L353 332L306 357L298 369L248 385Q215 379 181 374Q148 369 121 352L115 332H126L151 338Q218 324 276 289Q334 255 395 224L401 208H406L409 177Q406 147 403 118Q401 89 380 67L353 52L384 50L401 58Q423 86 432 119Q442 152 444 189Q464 191 485 192Q506 193 519 210H517V218H522V224L514 228L500 241L483 247V252L473 255V261L456 266V271L428 296L415 363H419L425 354L547 232H552V228H558V222L614 180V174Q644 152 676 133Q707 114 746 110L765 119L774 160L771 174H765L761 197H755L749 210H740L736 218L705 257H699L691 274H686L666 321L727 390H738Q755 385 772 385Q790 385 808 385L854 404L866 415L871 429L860 468L849 470L846 487L824 509L813 532L800 543L790 559L757 582V573Q777 543 784 508Q790 474 796 437H774L744 449Q740 507 731 561Q721 615 699 665Q691 675 680 678Q669 681 655 679L599 650L597 642L583 637Q581 620 573 606Q566 592 569 573Q572 543 585 518Q597 493 616 470L680 418V406Q666 379 645 353Q624 327 630 290Q653 255 676 220Q699 185 713 147L702 144V149Q669 172 637 197Q605 222 577 249L536 280L533 288L514 299L500 319L489 329H483V335L464 354H459L448 371L428 393H423Q403 446 403 508Q403 570 401 631Q403 656 407 680Q411 704 417 729ZM378 681 380 673 376 629V509L378 466H372Q345 504 319 544Q293 584 287 634L298 662L376 684ZM666 584Q680 557 687 526Q694 495 691 462H680Q666 468 652 479Q639 491 628 504Q620 515 612 529Q605 543 608 559L622 584L647 592Z"};
window.YU_PATH={"W":1600,"H":1355,"s":[{"w":120.1,"p":[[513.0,122.7],[521.9,124.4],[535.1,128.0],[547.5,137.0],[557.5,149.5],[564.6,162.6],[570.3,175.8],[574.3,189.0],[577.0,202.3],[580.0,215.5],[581.9,228.5],[584.6,241.8],[587.0,255.0],[587.7,268.1],[589.0,281.3],[589.9,294.5],[590.2,307.7],[595.8,320.9],[607.5,331.6],[620.7,332.6],[634.0,328.4],[647.0,327.4],[660.2,326.7],[673.5,325.3],[686.7,326.7],[697.7,330.9]]},{"w":116.9,"p":[[606.3,340.6],[604.3,343.1],[600.2,347.2],[595.6,352.3],[590.9,358.2],[586.6,364.8],[580.9,370.7],[574.6,375.8],[568.0,380.1],[561.4,384.6],[555.1,389.7],[550.4,394.5],[547.8,397.7]]},{"w":110.1,"p":[[205.0,410.0],[195.0,419.0],[185.0,428.0],[175.0,437.0],[165.0,446.0],[155.0,455.0],[157.0,469.0],[159.0,483.0],[161.0,497.0],[163.0,511.0],[165.0,525.0],[176.2,516.8],[187.4,508.6],[198.6,500.4],[209.8,492.2],[229.7,487.8],[242.8,491.2],[256.0,493.5],[269.2,494.5],[282.4,494.9],[295.5,494.9],[308.7,494.5],[321.9,494.5],[335.1,493.5],[348.2,492.2],[361.4,490.2],[374.7,485.5],[387.9,479.5],[401.0,471.0],[414.2,462.7],[427.4,455.1],[440.6,447.8],[453.7,441.0],[466.9,432.4],[480.1,424.6],[493.3,418.0],[506.4,412.5],[519.6,409.0],[532.8,406.0],[546.1,406.8],[559.0,417.5],[565.6,430.8],[565.6,443.8],[564.1,457.0],[563.4,470.3],[561.8,483.5],[560.1,496.7],[559.1,509.8],[560.4,523.0],[561.1,536.2],[557.5,549.3],[553.5,562.5],[550.4,575.7],[546.5,588.9],[542.4,602.2],[536.2,613.1],[524.0,619.6],[511.3,628.7],[501.1,641.7],[491.4,654.8],[481.5,668.0],[472.1,681.2],[463.2,694.4],[454.5,707.6],[445.7,720.7],[437.7,733.9],[430.3,747.1],[423.5,760.2],[416.8,773.4],[411.8,786.6],[407.8,799.9],[403.2,813.1],[400.0,826.2],[398.1,839.4],[396.2,852.6],[396.2,865.7],[400.2,878.9],[408.8,891.7],[420.8,899.7],[434.0,904.6],[447.1,908.7],[460.3,913.6],[473.5,920.7],[486.7,927.7],[499.9,932.2],[513.0,935.1],[526.2,937.5],[539.2,934.3],[547.2,922.9],[547.8,909.7],[546.2,896.5],[546.1,883.4],[545.2,870.2],[543.8,857.0],[543.1,843.7],[541.6,830.5],[541.6,817.4],[541.8,804.2],[543.4,791.0],[543.8,777.9],[543.8,764.7],[543.8,751.5],[543.8,738.3],[543.8,725.1],[543.8,712.0],[543.8,698.8],[543.8,685.5],[543.8,672.5],[545.2,659.3],[546.1,646.0],[546.1,632.8],[545.2,620.7],[544.7,617.5]]},{"w":176.3,"p":[[561.1,529.6],[573.5,526.5],[585.6,522.7],[597.5,514.0],[608.8,501.1],[620.7,488.5],[634.0,476.9],[646.3,463.7],[658.0,452.0],[671.1,439.5],[682.7,426.4],[695.4,414.3],[708.1,403.9],[719.9,391.2],[732.8,379.4],[746.0,368.0],[759.1,356.8],[772.3,345.0],[785.5,333.0],[798.6,322.8],[811.8,312.4],[825.0,301.8],[837.0,290.8],[849.2,280.6],[862.5,270.3],[875.5,260.3],[888.7,251.3],[902.0,242.7],[915.2,233.7],[928.3,225.2],[941.5,221.8],[954.7,220.0],[967.9,223.5],[977.6,235.2],[979.0,248.4],[977.3,261.6],[973.0,274.7],[964.7,287.9],[955.4,301.1],[946.8,314.3],[938.4,327.4],[929.5,340.6],[919.0,353.3],[909.3,365.1],[900.3,378.0],[891.7,391.2],[884.7,404.3],[877.4,417.5],[870.7,430.8],[868.2,443.8],[870.2,457.0],[873.6,470.3],[882.0,483.5],[892.4,496.7],[902.9,509.8],[913.2,523.0],[922.6,536.2],[929.5,549.3],[933.5,562.5],[941.8,574.7],[954.7,578.0],[967.9,575.4],[981.0,573.3],[994.2,571.5],[1007.4,571.4],[1020.6,570.1],[1033.7,569.1],[1046.9,570.4],[1060.2,572.5],[1073.1,577.4],[1082.7,588.9],[1086.0,602.2],[1083.4,615.2],[1081.7,628.5],[1078.0,641.7],[1072.5,654.8],[1066.8,668.0],[1061.6,681.2],[1057.5,694.4],[1051.6,707.6],[1044.7,720.7],[1038.2,733.9],[1030.6,747.1],[1019.7,760.2],[1010.7,770.2]]},{"w":170.0,"p":[[945.8,586.7],[942.2,595.6],[930.5,604.8],[917.3,609.2],[904.1,613.1],[891.0,618.5],[877.8,627.1],[864.6,637.0],[851.5,647.7],[838.3,659.3],[827.0,672.5],[818.4,685.5],[810.8,698.8],[804.5,712.0],[800.6,725.1],[798.5,738.3],[796.8,751.5],[795.0,764.7],[794.8,777.9],[798.9,791.0],[806.1,804.2],[814.8,816.5],[827.3,823.5],[840.4,828.8],[853.6,832.8],[866.8,835.4],[880.0,838.1],[893.1,835.0],[906.3,825.7],[917.6,813.1],[923.5,799.9],[928.8,786.6],[932.9,773.4],[936.6,760.2],[939.5,747.1],[942.5,733.9],[944.7,720.7],[946.7,707.6],[948.1,694.4],[948.4,681.2],[949.8,668.0],[950.3,654.8],[950.3,641.7],[951.3,628.5],[952.4,615.2],[951.7,602.2],[951.3,598.8]]},{"w":164.2,"p":[[255.0,805.0],[244.2,800.8],[233.3,796.7],[222.5,792.5],[211.7,788.3],[200.8,784.2],[190.0,780.0],[180.0,783.3],[170.0,786.7],[160.0,790.0],[150.0,793.3],[140.0,796.7],[130.0,800.0],[124.2,808.3],[118.3,816.7],[112.5,825.0],[106.7,833.3],[100.8,841.7],[95.0,850.0],[94.2,861.7],[93.3,873.3],[92.5,885.0],[91.7,896.7],[90.8,908.3],[90.0,920.0],[94.2,930.8],[98.3,941.7],[102.5,952.5],[106.7,963.3],[110.8,974.2],[115.0,985.0],[124.2,992.5],[133.3,1000.0],[142.5,1007.5],[151.7,1015.0],[160.8,1022.5],[170.0,1030.0],[181.7,1033.3],[193.3,1036.7],[205.0,1040.0],[216.7,1043.3],[228.3,1046.7],[240.0,1050.0],[249.0,1048.5],[258.0,1047.0],[267.0,1045.5],[276.0,1044.0],[285.0,1042.5],[294.4,1041.4],[302.1,1054.7],[309.7,1067.9],[318.0,1081.1],[326.3,1094.3],[335.1,1107.4],[344.1,1120.6],[353.4,1133.8],[364.1,1146.9],[376.8,1158.4],[390.0,1167.7],[403.2,1176.3],[416.4,1183.0],[429.6,1188.7],[442.7,1194.2],[455.9,1197.8],[469.2,1201.2],[482.2,1204.1],[495.4,1206.2],[508.7,1207.8],[521.9,1208.8],[535.1,1210.2],[548.2,1209.5],[561.4,1208.5],[574.6,1208.5],[587.7,1207.8],[600.9,1206.2],[614.1,1205.3],[627.3,1204.1],[640.6,1204.1],[653.6,1202.9],[666.9,1201.9],[680.1,1200.5],[693.2,1199.5],[706.4,1197.9],[719.6,1197.5],[732.8,1197.5],[746.0,1196.0],[759.1,1195.3],[772.3,1195.3],[785.5,1193.9],[798.6,1193.2],[811.8,1191.6],[825.0,1190.9],[838.3,1190.2],[851.5,1188.7],[864.6,1188.2],[877.8,1186.7],[891.0,1185.0],[904.1,1183.3],[917.3,1181.2],[930.5,1178.4],[943.7,1176.0],[956.9,1173.3],[970.0,1170.1],[983.2,1166.3],[996.5,1162.4],[1009.5,1158.2],[1022.8,1154.4],[1036.0,1150.4],[1049.2,1143.3],[1062.4,1135.0],[1075.5,1127.2],[1088.7,1117.7],[1100.0,1105.3],[1106.7,1092.1],[1115.6,1079.8],[1125.8,1067.9],[1132.2,1054.7],[1138.1,1041.4],[1144.8,1028.4],[1151.0,1015.1],[1157.6,1001.9],[1161.4,988.9],[1165.3,975.6],[1169.3,962.4],[1173.6,949.2],[1177.9,936.0],[1181.2,922.9],[1185.3,909.7],[1188.8,896.5],[1189.8,884.4],[1189.8,881.1]]}]};
/* 槌橋泰雅 ポートフォリオ：動き
   見せ場：最初の画面で大字「遊」を草書で一画ずつ書く（墨が飛び、最後に落款）。字は押すともう一度書く。
   そのほか：なめらかなスクロール（Lenis）・節の見出しの朱の一線・図版は襖が開く・筆先のカーソル。
   動きを減らす設定のときは、全部最後の形で止めて見せる。 */
(function(){
  var doc = document.documentElement;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = matchMedia('(hover:hover) and (pointer:fine)').matches;
  doc.classList.add('js');
  window.__appReady = true;

  /* ---------- アドレスのコピー ---------- */
  var btn = document.getElementById('copy'), mail = document.getElementById('mail');
  if(btn && mail){
    var label = btn.innerHTML;
    btn.addEventListener('click', function(){
      var txt = mail.textContent.trim();
      function done(m){ btn.innerHTML = m; var live = document.getElementById('copy-live'); if(live) live.textContent = m.replace(/<br>/g, ''); btn.classList.add('done'); setTimeout(function(){ btn.innerHTML = label; btn.classList.remove('done'); }, 1900); }
      function fallback(){
        try{ var r = document.createRange(); r.selectNodeContents(mail); var s = getSelection(); s.removeAllRanges(); s.addRange(r); done('選択済み'); }
        catch(e){ done('手で<br>コピー'); }
      }
      if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function(){ done('コピー済み'); }).catch(fallback);
      else fallback();
    });
  }

  /* ---------- なめらかなスクロール ---------- */
  var lenis = null;
  if(!reduce && window.Lenis){
    lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 0.95 });
    window.__lenis = lenis;
    (function raf(t){ lenis.raf(t); requestAnimationFrame(raf); })(0);
    document.querySelectorAll('a[href^="#"]').forEach(function(a){
      a.addEventListener('click', function(e){
        var id = a.getAttribute('href'); var el = id.length > 1 ? document.querySelector(id) : document.body;
        if(!el) return; e.preventDefault();
        var w = window.__navWipe && window.__navWipe(el, id, e); if(w){ if(w !== 'busy') history.replaceState(null, '', id); return; }   // 墨の幕で場面を切り替える（motion.js）
        lenis.scrollTo(el, { offset: id === '#top' ? 0 : -64, duration: 1.4, onComplete: function(){ focusTo(el); } });
        history.replaceState(null, '', id);
      });
    });
  }
  // 飛んだ先へキーボードの位置も移す（目次をもう一度たどらずに済むように）
  function focusTo(el){ if(!el || el === document.body) return; if(!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); }
  window.__focusTo = focusTo;
  function onScroll(fn){ if(lenis) lenis.on('scroll', fn); addEventListener('scroll', fn, { passive: true }); fn(); }

  /* ---------- ヘッダーと目次 ---------- */
  var hd = document.querySelector('.hd');
  var navLinks = [].slice.call(document.querySelectorAll('.nav a'));
  var navBox = document.querySelector('.hd .nav'), lastOn = null;
  var secs = navLinks.map(function(a){ return document.querySelector(a.getAttribute('href')); });
  var prog = document.querySelector('.hd .prog');
  onScroll(function(){
    var y = scrollY;
    if(hd) hd.classList.toggle('solid', y > 40);
    if(prog) prog.style.transform = 'scaleX(' + Math.min(1, y / Math.max(1, document.documentElement.scrollHeight - innerHeight)).toFixed(4) + ')';
    var cur = -1;
    secs.forEach(function(s, i){ if(s && s.getBoundingClientRect().top < innerHeight * 0.35) cur = i; });
    navLinks.forEach(function(a, i){ var on = i === cur; a.classList.toggle('on', on); if(on){ a.setAttribute('aria-current', 'location'); if(a !== lastOn && navBox && navBox.scrollWidth > navBox.clientWidth) navBox.scrollTo({ left: Math.max(0, navBox.scrollLeft + a.getBoundingClientRect().left - navBox.getBoundingClientRect().left - 16), behavior: 'smooth' }); lastOn = a; } else a.removeAttribute('aria-current'); });
  });

  /* ---------- 節の見出しの朱の一線（筆で引いた形） ---------- */
  function brushPath(seed){
    var r = seed, rnd = function(){ r = (r * 9301 + 49297) % 233280; return r / 233280; };
    var n = 24, top = [], bot = [];
    for(var i = 0; i <= n; i++){
      var t = i / n, x = 2 + t * 196;
      var w = (t < .08 ? t / .08 : t > .8 ? Math.max(.12, (1 - t) / .2) : 1) * (5.2 + rnd() * 1.6);
      var c = 8 + Math.sin(t * 2.4 + seed) * 1.2 - t * 1.4;
      top.push(x.toFixed(1) + ' ' + (c - w / 2 - rnd() * .8).toFixed(1));
      bot.unshift(x.toFixed(1) + ' ' + (c + w / 2 + rnd() * .8).toFixed(1));
    }
    return 'M' + top.join(' L') + ' L' + bot.join(' L') + 'Z';
  }
  document.querySelectorAll('.rule').forEach(function(el, i){
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 200 16'); s.setAttribute('preserveAspectRatio', 'none'); s.setAttribute('class', 'rule'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<path d="' + brushPath(i * 37 + 11) + '"/>';
    el.replaceWith(s);
  });

  /* ---------- 図版を襖の枠に入れる：縁と金の引手のついた二枚の襖。見えたら少しだけ開いて、ひと呼吸おいて左右へ引かれる ---------- */
  document.querySelectorAll('.media figure').forEach(function(f){
    var img = f.querySelector('img'); if(!img || img.parentElement.classList.contains('fr')) return;
    var fr = document.createElement('div'); fr.className = 'fr'; img.replaceWith(fr); fr.appendChild(img);
    fr.insertAdjacentHTML('beforeend', '<span class="fs l" aria-hidden="true"><i></i></span><span class="fs r" aria-hidden="true"><i></i></span><span class="seam" aria-hidden="true"></span>');
    // 遊び：図版を押すと、襖が閉まって（トン）また開く
    var busy = false;
    fr.addEventListener('animationend', function(e){ if(e.target.classList.contains('r')) fr.classList.add('open'); });
    fr.addEventListener('click', function(){
      if(busy || reduce || !f.classList.contains('is-visible')) return; busy = true;
      fr.classList.remove('again', 'open'); fr.classList.add('shut');
      setTimeout(function(){ fr.classList.add('thud'); }, 420);
      setTimeout(function(){ fr.classList.remove('shut', 'thud'); void fr.offsetWidth; fr.classList.add('again'); }, 760);
      setTimeout(function(){ busy = false; }, 2600);
    });
  });

  /* ---------- 遊び：紙のどこかを押すと、そこに墨が一滴落ちて、にじんで、ゆっくり乾いて消える ---------- */
  (function(){
    if(reduce) return;
    var c = null, x = null, drops = [], raf = 0, dpr = Math.min(2, window.devicePixelRatio || 1);
    var size = function(){ c.width = Math.round(innerWidth * dpr); c.height = Math.round(innerHeight * dpr); };
    var blob = function(cx0, cy0, R, seed, k){
      x.beginPath();
      for(var j = 0; j <= 28; j++){
        var a = j / 28 * Math.PI * 2, n = Math.sin(a * 3 + seed) * 0.09 + Math.sin(a * 5 + seed * 2.3) * 0.06 + Math.sin(a * 9 + seed * 4.1) * 0.03;
        var rr = R * k * (1 + n), px = cx0 + Math.cos(a) * rr, py = cy0 + Math.sin(a) * rr;
        j ? x.lineTo(px, py) : x.moveTo(px, py);
      }
      x.closePath(); x.fill();
    };
    var draw = function(now){
      x.clearRect(0, 0, c.width, c.height);
      drops = drops.filter(function(d){ return now - d.t < 3600; });
      drops.forEach(function(d){
        var age = (now - d.t) / 1000, sy = (d.y0 - scrollY) * dpr, sx0 = d.x * dpr;
        var a = age < 1.1 ? 1 : Math.max(0, 1 - (age - 1.1) / 2.4);
        var g = Math.min(1, age / 0.22); g = 1 - Math.pow(1 - g, 3);
        // にじみ：外へ薄く広がる輪
        x.fillStyle = 'rgba(20,17,15,' + (0.16 * a).toFixed(3) + ')'; blob(sx0, sy, d.R * dpr, d.s + 1, g * (1.25 + Math.min(0.5, age * 0.4)));
        x.fillStyle = 'rgba(20,17,15,' + (0.86 * a).toFixed(3) + ')'; blob(sx0, sy, d.R * dpr, d.s, g);
        d.sp.forEach(function(p){
          if(age < p.at) return;
          var h = Math.min(1, (age - p.at) / 0.12);
          x.fillStyle = 'rgba(20,17,15,' + (0.8 * a).toFixed(3) + ')';
          blob(sx0 + Math.cos(p.a) * p.d * h * dpr, sy + Math.sin(p.a) * p.d * h * dpr, p.r * dpr, p.s, 1);
        });
      });
      if(drops.length) raf = requestAnimationFrame(draw); else { raf = 0; x.clearRect(0, 0, c.width, c.height); }
    };
    document.addEventListener('click', function(e){
      if(e.button !== 0 || e.target.closest('a,button,input,textarea,select,label,summary,[role="button"],.sho,.media,.pn,.byobu,.hd,#copy')) return;
      var sel = window.getSelection && String(window.getSelection()); if(sel) return;
      if(!c){
        c = document.createElement('canvas'); c.className = 'drop'; c.setAttribute('aria-hidden', 'true'); document.body.appendChild(c);
        x = c.getContext('2d'); size(); addEventListener('resize', size);
      }
      var R = 7 + Math.random() * 6, s = Math.random() * 9, sp = [], n = 5 + (Math.random() * 6 | 0), dir = Math.random() * Math.PI * 2;
      for(var j = 0; j < n; j++){
        var a = dir + (Math.random() - 0.5) * 2.2;
        sp.push({ a: a, d: R * (1.6 + Math.random() * 2.6), r: R * (0.09 + Math.random() * 0.22), s: Math.random() * 9, at: 0.03 + Math.random() * 0.12 });
      }
      drops.push({ x: e.clientX, y0: e.clientY + scrollY, R: R, s: s, sp: sp, t: performance.now() });
      if(drops.length > 14) drops.shift();
      if(!raf) raf = requestAnimationFrame(draw);
    });
  })();

  /* ---------- 出てくる動き ---------- */
  var revT = [].slice.call(document.querySelectorAll('.work .body, .about .txt, .tl, .ba > h4, .ba > p, .card, .contact, #analysis .in > p, #analysis .in > .links, footer .in'));
  revT.forEach(function(el){ el.classList.add('rev'); });
  document.querySelectorAll('.grid4').forEach(function(g){ [].slice.call(g.children).forEach(function(c, i){ c.style.setProperty('--d', (i * 0.1) + 's'); }); });
  document.querySelectorAll('.media').forEach(function(g){ [].slice.call(g.children).forEach(function(c, i){ c.style.setProperty('--d', (i * 0.14) + 's'); }); });
  var targets = revT.concat([].slice.call(document.querySelectorAll('.sh, .media figure')));
  if(reduce || !('IntersectionObserver' in window)){
    targets.forEach(function(el){ el.classList.add('is-visible'); });
  } else {
    var ioRan = false;
    var io = new IntersectionObserver(function(es){
      ioRan = true;
      es.forEach(function(e){ if(e.isIntersecting){ e.target.classList.add('is-visible'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -12% 0px' });
    targets.forEach(function(el){ io.observe(el); });
    // 保険：観測が一度も呼ばれない環境だけ全部見せる（観測は登録した直後に必ず1回呼ばれる。スクロールせずに待つ人の分まで一斉に出さない）
    setTimeout(function(){ if(!ioRan) targets.forEach(function(el){ el.classList.add('is-visible'); }); }, 3000);
  }

  /* ---------- 年表の墨の線はスクロールに合わせて伸びる ---------- */
  var tl = document.querySelector('.tl');
  if(tl && !reduce) onScroll(function(){
    var r = tl.getBoundingClientRect(), k = (innerHeight * 0.8 - r.top) / r.height;
    tl.style.setProperty('--tlp', Math.max(0, Math.min(1, k)).toFixed(3));
  });

  /* ---------- スクロール演出と墨のカーソル（GSAP・WebGL）は、読み込みが落ち着いてから別のファイルで ---------- */
  (function(){
    var load = function(){ var sc = document.createElement('script'); sc.src = 'assets/motion.js?v=5b265764'; sc.async = true; document.body.appendChild(sc); };
    var idle = function(){ ('requestIdleCallback' in window) ? requestIdleCallback(load, { timeout: 3000 }) : setTimeout(load, 800); };
    if(document.readyState === 'complete') idle(); else addEventListener('load', idle);
  })();

  /* ---------- 最初の画面：墨龍の間の幕開けと同じ「遊」と落款。墨が紙にしみて字が締まり、判を押す ---------- */
  var sho = document.querySelector('.sho');
  var h1 = document.querySelector('h1.vt'), foot = document.querySelector('.hero-foot'), hero = document.querySelector('.hero');
  // 見出しを1文字ずつに（<br> は残す）
  if(h1){
    var i = 0, frag = document.createDocumentFragment();
    [].slice.call(h1.childNodes).forEach(function(node){
      if(node.nodeType === 1){ frag.appendChild(node.cloneNode(true)); return; }
      node.textContent.split('').forEach(function(c){
        var sp = document.createElement('span'); sp.className = 'ch'; sp.textContent = c; sp.style.setProperty('--d', (i++ * 0.045) + 's'); frag.appendChild(sp);
      });
    });
    h1.innerHTML = ''; h1.appendChild(frag);
  }
  function finishText(){
    if(h1) h1.classList.add('go');
    if(foot) foot.classList.add('go');
  }
  function shoDone(){ if(window.__shoDone) return; window.__shoDone = true; document.dispatchEvent(new Event('sho:done')); }
  if(!sho || reduce){
    if(sho) sho.classList.add('shown', 'sealed');
    finishText(); shoDone();
  } else {
    var yu = sho.querySelector('.yu'), P = window.YU_PATH;
    var body = new Image(), spl = new Image(), started = false, finished = false, loaded = 0;
    var go = function(){
      if(started) return; started = true;
      if(!P || !body.naturalWidth || !spl.naturalWidth){ plainIn(); return; }
      var begin = function(){ requestAnimationFrame(function(){ requestAnimationFrame(function(){ setTimeout(function(){ write(false); }, 220); }); }); };
      if(document.hidden){ document.addEventListener('visibilitychange', function v(){ if(!document.hidden){ document.removeEventListener('visibilitychange', v); begin(); } }); } else begin();
    };
    // 絵が届かないときは、前と同じように「遊」をにじませて出す
    var plainIn = function(){
      sho.classList.add('shown');
      setTimeout(stamp, 1050);
      setTimeout(function(){ finishText(); shoDone(); }, 1350);
    };
    var stamp = function(){
      sho.classList.remove('sealed'); void sho.offsetWidth; sho.classList.add('sealed');
      if(hero){ hero.classList.remove('shake'); void hero.offsetWidth; hero.classList.add('shake'); }
    };
    /* 書き順どおりに書く：墨龍の間の幕開けと同じ6画の芯線に沿って、同じ墨の形を筆の速さで出していく */
    var wCv = null, wCx = null, wMk = null, wMx = null, wSk = null, wSx = null, wRaf = 0;
    var write = function(again){
      if(!wCv){
        wCv = document.createElement('canvas'); wCv.className = 'yu-cv'; wCv.setAttribute('aria-hidden', 'true'); sho.insertBefore(wCv, yu);
        wMk = document.createElement('canvas'); wSk = document.createElement('canvas');
      }
      var r = sho.getBoundingClientRect(), dpr = Math.min(1.25, window.devicePixelRatio || 1);
      var Wc = Math.max(1, Math.round(r.width * dpr)), Hc = Math.max(1, Math.round(r.height * dpr));
      wCv.width = wMk.width = wSk.width = Wc; wCv.height = wMk.height = wSk.height = Hc;
      wCx = wCv.getContext('2d'); wMx = wMk.getContext('2d'); wSx = wSk.getContext('2d');
      var f = Wc / P.W;
      // 1画ごとの時間：入りはゆっくり、走りは速く。画と画のあいだは筆が宙を移る
      var t = 0.12, plan = P.s.map(function(s, i){
        var L = 0, d = [0];
        for(var k = 1; k < s.p.length; k++){ L += Math.hypot(s.p[k][0] - s.p[k-1][0], s.p[k][1] - s.p[k-1][1]); d.push(L); }
        var dur = 0.16 + L / 2300, t0 = t + (i ? (i === 2 || i === 5 ? 0.26 : 0.1) : 0);
        t = t0 + dur;
        return { s: s, L: L, d: d, t0: t0, t1: t };
      });
      var tEnd = t, tSeal = tEnd + 0.42, tText = tSeal + 0.3, hit = plan.map(function(){ return false; });
      var ease = function(u){ return u < 0 ? 0 : u > 1 ? 1 : u * u * (3 - 2 * u) * 0.55 + u * 0.45; };
      var line = function(c, q, upto, w){
        var p = q.s.p; c.lineWidth = w * f; c.beginPath(); c.moveTo(p[0][0] * f, p[0][1] * f);
        for(var k = 1; k < p.length; k++){
          if(q.d[k] <= upto){ c.lineTo(p[k][0] * f, p[k][1] * f); continue; }
          var a = (upto - q.d[k-1]) / (q.d[k] - q.d[k-1] || 1);
          c.lineTo((p[k-1][0] + (p[k][0] - p[k-1][0]) * a) * f, (p[k-1][1] + (p[k][1] - p[k-1][1]) * a) * f); break;
        }
        if(p.length === 1) c.lineTo(p[0][0] * f + 0.1, p[0][1] * f);
        c.stroke();
      };
      [wMx, wSx].forEach(function(c){ c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = '#000'; });
      yu.style.transition = 'none'; sho.classList.remove('shown', 'sealed'); sho.classList.add('writing');
      var last = 0, tt = 0;
      cancelAnimationFrame(wRaf);
      var frame = function(now){
        tt += last ? Math.min(1 / 30, (now - last) / 1000) : 0; last = now;
        wMx.clearRect(0, 0, Wc, Hc); wSx.clearRect(0, 0, Wc, Hc);
        plan.forEach(function(q, i){
          if(tt < q.t0) return;
          var u = ease((tt - q.t0) / (q.t1 - q.t0));
          line(wMx, q, u * q.L, q.s.w * 1.55);
          if(tt >= q.t1){
            // 筆が紙を離れた瞬間、その画の飛び散りが外へ広がる
            var g = Math.min(1, (tt - q.t1) / 0.28); g = 1 - Math.pow(1 - g, 3);
            line(wSx, q, q.L, q.s.w * (1.6 + 5.5 * g));
            if(!hit[i]){ hit[i] = true; if(q.s.w > 90 && hero){ hero.classList.remove('shake'); void hero.offsetWidth; hero.classList.add('shake'); } }
          }
        });
        wCx.clearRect(0, 0, Wc, Hc);
        wCx.globalCompositeOperation = 'source-over'; wCx.drawImage(wSk, 0, 0);
        wCx.globalCompositeOperation = 'source-in'; wCx.drawImage(spl, 0, 0, Wc, Hc);
        // 書き終えたら、どの画にも届かなかった飛び散りも薄く浮かぶ
        wCx.globalCompositeOperation = 'source-over';
        if(tt > tEnd){ wCx.globalAlpha = Math.min(1, (tt - tEnd) / 0.35); wCx.drawImage(spl, 0, 0, Wc, Hc); wCx.globalAlpha = 1; }
        // 筆が届かなかった細部（書き始めの端など）も書き終えたら型を広げて浮かべる：絵と入れ替わる瞬間に足されないように（濃さは絵と同じまま）
        if(tt > tEnd){ wMx.globalAlpha = Math.min(1, (tt - tEnd) / 0.35); wMx.fillRect(0, 0, Wc, Hc); wMx.globalAlpha = 1; }
        wMx.globalCompositeOperation = 'source-in'; wMx.drawImage(body, 0, 0, Wc, Hc); wMx.globalCompositeOperation = 'source-over';
        wCx.drawImage(wMk, 0, 0);
        if(tt >= tSeal && !sho.classList.contains('sealed')) stamp();
        if(tt >= tText && !finished){ finished = true; finishText(); shoDone(); }
        if(tt < tText + 0.1){ wRaf = requestAnimationFrame(frame); return; }
        // 書き終えた字は元の絵と入れ替える（同じ墨。大きさが変わっても崩れない）
        sho.classList.add('shown'); sho.classList.remove('writing'); wCv.style.opacity = '0';
      };
      wCv.style.opacity = '1';
      wRaf = requestAnimationFrame(frame);
    };
    var onImg = function(){ if(++loaded === 2) go(); };
    body.onload = spl.onload = onImg; body.onerror = spl.onerror = function(){ loaded = -9; go(); };
    body.src = 'assets/img/yu_body.webp'; spl.src = 'assets/img/yu_spl.webp';
    setTimeout(go, 3500);            // 保険：絵が届かなくても先へ
    setTimeout(finishText, 6000);    // 保険：本文は必ず見せる
    // 遊び：「遊」を押すと、もう一度書く
    sho.addEventListener('click', function(){ if(finished && body.naturalWidth && spl.naturalWidth && P) write(true); });
    sho.style.cursor = 'pointer'; sho.title = 'もう一度書く';
    /* 字はスクロールで少し遅れて上がり、薄れる */
    onScroll(function(){
      var y = scrollY, h = innerHeight;
      if(y > h * 1.2) return;
      sho.style.transform = 'translateY(' + (y * 0.16).toFixed(1) + 'px)';
      sho.style.opacity = Math.max(0, 1 - y / (h * 0.95)).toFixed(3);
    });
  }

  /* ---------- カーソル：筆先と、すぐ消える墨の跡 ---------- */
  if(fine && !reduce){
    var tr = document.createElement('canvas'); tr.id = 'trail'; tr.setAttribute('aria-hidden', 'true');
    var tip = document.createElement('div'); tip.className = 'tip'; tip.setAttribute('aria-hidden', 'true');
    document.body.appendChild(tr); document.body.appendChild(tip);
    var tc = tr.getContext('2d'), pts = [], mx = -99, my = -99, lastT = 0, live = false;
    function tsize(){ dpr = Math.min(2, devicePixelRatio || 1); tr.width = innerWidth * dpr; tr.height = innerHeight * dpr; tc.setTransform(dpr, 0, 0, dpr, 0, 0); }
    tsize(); addEventListener('resize', tsize);
    addEventListener('pointermove', function(e){
      if(e.pointerType !== 'mouse') return;
      mx = e.clientX; my = e.clientY; tip.style.transform = 'translate(' + mx + 'px,' + my + 'px)'; tip.classList.add('on');
      var t = e.target && e.target.closest ? e.target.closest('a,button') : null; tip.classList.toggle('hot', !!t);
      var now = performance.now(), last = pts[pts.length - 1];
      var v = last ? Math.hypot(mx - last.x, my - last.y) / Math.max(1, now - last.t) : 0;
      pts.push({ x: mx, y: my, t: now, w: Math.max(1.2, 7 - v * 3.2) });
      if(!live){ live = true; requestAnimationFrame(draw); }
    }, { passive: true });
    document.addEventListener('pointerleave', function(){ tip.classList.remove('on'); });
    function draw(now){
      tc.clearRect(0, 0, innerWidth, innerHeight);
      while(pts.length && now - pts[0].t > 520) pts.shift();
      for(var k = 1; k < pts.length; k++){
        var a = pts[k - 1], b = pts[k], age = 1 - (now - b.t) / 520;
        tc.strokeStyle = 'rgba(27,25,22,' + (age * 0.22).toFixed(3) + ')'; tc.lineWidth = b.w * age; tc.lineCap = 'round';
        tc.beginPath(); tc.moveTo(a.x, a.y); tc.lineTo(b.x, b.y); tc.stroke();
      }
      if(pts.length > 1) requestAnimationFrame(draw); else { live = false; tc.clearRect(0, 0, innerWidth, innerHeight); }
    }
  }
  /* ---------- 実演1：Prism の推移グラフを筆の線で描く（表は JS なしでも読める） ---------- */
  document.querySelectorAll('.demo-chart').forEach(function(fig){
    var rows = [].slice.call(fig.querySelectorAll('tbody tr')), plot = fig.querySelector('.dc-plot');
    var D = rows.map(function(r){ return { k: r.querySelector('th').textContent, v: +r.querySelector('td').textContent.replace(/,/g, '') }; });
    if(!plot || D.length < 2 || D.some(function(d){ return !isFinite(d.v); })) return;
    var W, H = 230, L = 18, R = 18, T = 34, B = 40, P, svg, NS = 'http://www.w3.org/2000/svg', cur = -1;
    var lo = Math.min.apply(null, D.map(function(d){ return d.v; })), hi = Math.max.apply(null, D.map(function(d){ return d.v; }));
    var lo0 = lo, hi0 = hi, pad = (hi - lo) * .35; lo -= pad; hi += pad;
    var tip = document.createElement('p'); tip.className = 'dc-tip'; tip.setAttribute('aria-live', 'polite');
    // 画面の幅に合わせて描く（SVG の1単位＝画面の1px。スマホでも字と点が小さくならない）
    function draw(){
      var w = Math.max(280, Math.round(plot.getBoundingClientRect().width));
      if(w === W && svg) return; W = w; L = W < 420 ? 30 : 18;
      var X = function(i){ return L + i * (W - L - R) / (D.length - 1); }, Y = function(v){ return T + (hi - v) / (hi - lo) * (H - T - B); };
      P = D.map(function(d, i){ return [X(i), Y(d.v)]; }); var d0 = 'M' + P[0].join(' ');
      for(var i = 1; i < P.length; i++){ var a = P[i - 1], b = P[i], m = (b[0] - a[0]) * .42; d0 += 'C' + (a[0] + m) + ' ' + a[1] + ' ' + (b[0] - m) + ' ' + b[1] + ' ' + b[0] + ' ' + b[1]; }
      var fresh = !svg; if(fresh){ svg = document.createElementNS(NS, 'svg'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false'); }
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      // 目盛り：いちばん高い年と低い年の値（兆円）を左端に
      var h = '<path class="dc-base" d="M' + L + ' ' + (H - B + 8) + 'H' + (W - R) + '"/>';
      [hi0, lo0].forEach(function(v){ var y = Y(v); h += '<path class="dc-grid" d="M' + L + ' ' + y + 'H' + (W - R) + '"/><text class="dc-ax" x="' + (L - 4) + '" y="' + (y - 5) + '">' + (v / 1e6).toFixed(1) + '兆円</text>'; });
      h += '<path class="dc-wash" d="' + d0 + '"/><path class="dc-line" pathLength="1" d="' + d0 + '"/>';
      P.forEach(function(p, i){ h += '<g class="dc-pt" data-i="' + i + '"><circle cx="' + p[0] + '" cy="' + p[1] + '" r="5"/><text x="' + p[0] + '" y="' + (H - 14) + '">' + D[i].k.replace('年3月期', '') + '</text></g>'; });
      svg.innerHTML = h;
      if(fresh){ plot.appendChild(svg); plot.appendChild(tip); }
      if(cur >= 0) show(cur);
    }
    function show(i){
      cur = i; var p = P[i], prev = i ? (D[i].v / D[i - 1].v - 1) * 100 : null;
      var pw = plot.clientWidth, k = pw / W, px = p[0] * k, py = p[1] * k;
      // 狭い画面では増減を2行目に。吹き出しは枠の中に収め、上に入らないときは点の下に出す
      tip.textContent = D[i].k + '　' + (D[i].v / 1e6).toFixed(2) + '兆円' + (prev === null ? '' : (pw < 420 ? '\n' : '') + '（前の期から ' + (prev >= 0 ? '+' : '') + prev.toFixed(1) + '%）');
      var tw = tip.offsetWidth, th = tip.offsetHeight, top = py - th - 14;
      if(top < 0) top = py + 14;
      tip.style.left = Math.max(0, Math.min(pw - tw, px - tw / 2)) + 'px'; tip.style.top = top + 'px';
      tip.classList.add('on');
      [].forEach.call(svg.querySelectorAll('.dc-pt'), function(g){ g.classList.toggle('on', +g.getAttribute('data-i') === i); });
    }
    draw();
    if('ResizeObserver' in window) new ResizeObserver(function(){ draw(); }).observe(plot);
    function near(e){ var r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W, best = 0;
      P.forEach(function(p, i){ if(Math.abs(p[0] - x) < Math.abs(P[best][0] - x)) best = i; }); show(best); }
    svg.addEventListener('pointermove', near);
    svg.addEventListener('pointerdown', near);   // スマホ：指で軽く触れただけでも出す
    svg.addEventListener('pointerleave', function(e){ if(e.pointerType === 'mouse') tip.classList.remove('on'); });
    // キーボードでも：表の行に触れたら同じ点を出す
    fig.classList.add('on');
    rows.forEach(function(r, i){ r.tabIndex = 0; r.addEventListener('focus', function(){ show(i); }); r.addEventListener('pointerenter', function(){ show(i); }); });
    if(reduce || !('IntersectionObserver' in window)) return;
    // 線を引く：長さは pathLength で 1 にそろえる（幅が変わって描き直しても途中で切れない）
    fig.classList.add('wait');
    var io = new IntersectionObserver(function(es){ if(es[0].isIntersecting){ io.disconnect(); fig.classList.remove('wait'); fig.classList.add('draw'); } }, { threshold: .45 });
    io.observe(fig);
  });

  /* ---------- 実演2：ケース問題を1問だけ解く ---------- */
  document.querySelectorAll('.demo-q').forEach(function(q){
    var res = q.querySelector('.q-res'), bs = [].slice.call(q.querySelectorAll('.q-opts button'));
    if(!res || !bs.length) return;
    q.classList.add('on');
    var label = { '◎': '最善', '○': '方向は合うが足りない', '△': '値段が合わない', '×': '外れ' };
    bs.forEach(function(b){
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', function(){
        bs.forEach(function(x){ x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); x.classList.toggle('pick', x === b); });
        var g = b.getAttribute('data-g');
        res.innerHTML = ''; var m = document.createElement('b'); m.className = 'q-g' + (g === '◎' ? ' best' : ''); m.textContent = g;
        var t = document.createElement('span'); t.textContent = '（' + label[g] + '）' + b.getAttribute('data-r');
        res.appendChild(m); res.appendChild(t);
        if(g === '◎'){ var e = document.createElement('span'); e.className = 'q-why'; e.textContent = 'マーケの最初の一歩は「誰に」。まず払える額で相手を絞り、人数×来る割合×回数で目標に届くかを確かめます。'; res.appendChild(e); }
        res.classList.remove('shown'); void res.offsetWidth; res.classList.add('shown');
      });
    });
  });
})();
