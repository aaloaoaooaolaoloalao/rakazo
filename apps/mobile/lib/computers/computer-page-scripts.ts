/**
 * Scripts the full-screen computer injects into the noVNC screen page: a trackpad that moves its
 * own pointer, two-finger scrolling and long-press right clicks on the screen, and the clipboard
 * between the phone and the remote desktop. Each one is safe to run more than once.
 */

/** Sent by the page with the remote desktop's clipboard, or when it has none to give. */
export type ComputerPageMessage = { clipboard: string } | { clipboardUnsupported: true };

const post = (body: string) =>
  `window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify(${body}))`;

/** Reads a message this module's scripts posted, or null for any other page message. */
export function computerPageMessage(data: string): ComputerPageMessage | null {
  if (!data.startsWith("{")) return null;
  try {
    const parsed: unknown = JSON.parse(data);
    if (!parsed || typeof parsed !== "object") return null;
    if ("sparkClipboard" in parsed && typeof parsed.sparkClipboard === "string")
      return { clipboard: parsed.sparkClipboard };
    if ("sparkClipboardUnsupported" in parsed) return { clipboardUnsupported: true };
    return null;
  } catch {
    return null;
  }
}

/** Installed before the page loads, so it sees the remote session as noVNC creates it. */
export const CLIPBOARD_BRIDGE_SCRIPT = `(function(){
  if(window.__sparkClipboardBridgeInstalled)return;
  window.__sparkClipboardBridgeInstalled=true;
  var KEYSYM={Control_L:0xffe3,Control_R:0xffe4,v:0x76};
  window.__sparkPasteHostText=function(text){
    var rfb=window.__sparkRFB||(window.UI&&window.UI.rfb)||window.rfb;
    if(!rfb||rfb.viewOnly||!text)return false;
    var state=rfb._rfbConnectionState;
    if(state&&state!=="connected")return false;
    var sendKey=rfb.sendKey&&rfb.sendKey.bind(rfb);
    if(!sendKey||typeof rfb.clipboardPasteFrom!=="function")return false;
    sendKey(KEYSYM.Control_L,"ControlLeft",false);
    sendKey(KEYSYM.Control_R,"ControlRight",false);
    rfb.clipboardPasteFrom(text);
    sendKey(KEYSYM.Control_L,"ControlLeft",true);
    sendKey(KEYSYM.v,"KeyV",true);
    sendKey(KEYSYM.v,"KeyV",false);
    sendKey(KEYSYM.Control_L,"ControlLeft",false);
    return true;
  };
  var orig=EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener=function(type,listener,options){
    if(type==="clipboard"&&this&&typeof this.sendKey==="function"&&typeof this.clipboardPasteFrom==="function"){
      window.__sparkRFB=this;
      var wrapped=function(ev){
        if(typeof listener==="function")listener.call(this,ev);
        else if(listener&&typeof listener.handleEvent==="function")listener.handleEvent(ev);
        var text=ev&&ev.detail&&ev.detail.text;
        if(typeof text==="string"&&text)window.__sparkLastRemoteClipboard=text;
      };
      return orig.call(this,type,wrapped,options);
    }
    return orig.call(this,type,listener,options);
  };
})();true;`;

/** Pastes the phone's text on the remote desktop. */
export function pasteTextScript(text: string) {
  return `(function(){window.__sparkPasteHostText&&window.__sparkPasteHostText(${JSON.stringify(text)});})();true;`;
}

/** Posts the remote clipboard a moment after Copy was sent there, or says there was none. */
export const PULL_CLIPBOARD_SCRIPT = `(function(){
  setTimeout(function(){
    var text=window.__sparkLastRemoteClipboard;
    if(typeof text==="string"&&text){${post("{sparkClipboard:text}")};return;}
    ${post("{sparkClipboardUnsupported:true}")};
  },400);
})();true;`;

/** Fits the remote desktop into the page once it connects, and again as the page settles. */
export const FIT_DESKTOP_SCRIPT = `(function(){
  function fit(){
    var screen=document.getElementById("screen");
    if(screen){screen.style.width="100%";screen.style.height=window.innerHeight+"px";}
    window.dispatchEvent(new Event("resize"));
    var ui=window.UI;
    if(ui&&typeof ui.updateViewClip==="function"){try{ui.updateViewClip();}catch(e){}}
  }
  fit();
  [100,400,1000].forEach(function(delay){setTimeout(fit,delay);});
})();true;`;

/** On the screen itself: two fingers scroll, and holding one finger still is a right click. */
export const POINTER_GESTURES_SCRIPT = `(function(){
  if(window.__sparkPointerGestures)return;
  var screen=document.getElementById("screen");
  if(!screen)return;
  window.__sparkPointerGestures=true;
  var hold=null,origin=null,lastY=null;
  function point(touch){return{x:touch.clientX,y:touch.clientY};}
  function click(kind,p,button){
    var target=document.elementFromPoint(p.x,p.y)||screen;
    var init={bubbles:true,cancelable:true,clientX:p.x,clientY:p.y,button:button,buttons:button===2?2:1};
    target.dispatchEvent(new PointerEvent(kind,Object.assign({pointerType:"mouse"},init)));
    target.dispatchEvent(new MouseEvent(kind==="pointerdown"?"mousedown":"mouseup",init));
  }
  screen.addEventListener("touchstart",function(event){
    if(event.touches.length===1){
      origin=point(event.touches[0]);
      clearTimeout(hold);
      hold=setTimeout(function(){
        if(!origin)return;
        click("pointerdown",origin,2);
        click("pointerup",origin,2);
        origin=null;
      },500);
    }else{
      clearTimeout(hold);
      origin=null;
      lastY=event.touches.length?event.touches[0].clientY:null;
    }
  },{passive:true});
  screen.addEventListener("touchmove",function(event){
    if(event.touches.length===1&&origin){
      var next=point(event.touches[0]);
      if(Math.abs(next.x-origin.x)+Math.abs(next.y-origin.y)>12){clearTimeout(hold);origin=null;}
    }
    if(event.touches.length>=2){
      event.preventDefault();
      var y=event.touches[0].clientY;
      var delta=lastY==null?0:lastY-y;
      lastY=y;
      if(delta)screen.dispatchEvent(new WheelEvent("wheel",{bubbles:true,cancelable:true,clientX:event.touches[0].clientX,clientY:y,deltaY:delta}));
    }
  },{passive:false});
  function end(){clearTimeout(hold);lastY=null;}
  screen.addEventListener("touchend",end,{passive:true});
  screen.addEventListener("touchcancel",end,{passive:true});
})();true;`;

/** A pointer the trackpad drives over the desktop, starting in its middle. */
export const TRACKPAD_INSTALL_SCRIPT = `(function(){
  if(window.__sparkNativeTrackpad)return;
  window.__sparkNativeTrackpad={
    sensitivity:1.35,x:null,y:null,
    canvas:function(){
      var nodes=document.querySelectorAll("canvas"),best=null,area=0;
      for(var i=0;i<nodes.length;i++){
        var rect=nodes[i].getBoundingClientRect(),size=rect.width*rect.height;
        if(size>area){area=size;best=nodes[i];}
      }
      return best;
    },
    remote:function(){return(window.UI&&window.UI.rfb)||window.rfb||window.__sparkRFB||null;},
    place:function(dx,dy){
      var target=this.canvas();
      if(!target)return null;
      var bounds=target.getBoundingClientRect();
      var width=Math.max(1,bounds.width),height=Math.max(1,bounds.height);
      if(this.x==null)this.x=width/2;
      if(this.y==null)this.y=height/2;
      this.x=Math.max(0,Math.min(width-1,this.x+dx*this.sensitivity));
      this.y=Math.max(0,Math.min(height-1,this.y+dy*this.sensitivity));
      return{target:target,bounds:bounds,x:this.x,y:this.y};
    },
    send:function(kind,mask){
      var spot=this.place(0,0);
      if(!spot)return;
      var rfb=this.remote();
      if(rfb&&typeof rfb._sendMouse==="function")rfb._sendMouse(spot.x,spot.y,mask);
      var mouseKind=kind==="pointerdown"?"mousedown":kind==="pointerup"?"mouseup":"mousemove";
      var init={bubbles:true,cancelable:true,clientX:spot.bounds.left+spot.x,clientY:spot.bounds.top+spot.y,
        button:mask===4?2:0,buttons:mask===4?2:(mask===1?1:0),pointerId:1,pointerType:"mouse",isPrimary:true};
      spot.target.dispatchEvent(new PointerEvent(kind,init));
      spot.target.dispatchEvent(new MouseEvent(mouseKind,init));
    },
    move:function(dx,dy){this.place(dx,dy);if(this.x!=null)this.send("pointermove",0);},
    press:function(mask){
      if(this.x==null)this.place(0,0);
      this.send("pointerdown",mask);
      var self=this;
      setTimeout(function(){self.send("pointerup",0);},40);
    },
    scroll:function(dy){
      if(this.x==null)this.place(0,0);
      this.send("pointermove",dy>0?16:8);
      var self=this;
      setTimeout(function(){self.send("pointermove",0);},30);
    },
    recenter:function(){this.x=null;this.y=null;this.place(0,0);this.send("pointermove",0);}
  };
})();true;`;

const trackpad = (call: string) =>
  `window.__sparkNativeTrackpad&&window.__sparkNativeTrackpad.${call};true;`;

export const trackpadScripts = {
  move: (dx: number, dy: number) => trackpad(`move(${dx},${dy})`),
  click: () => trackpad("press(1)"),
  rightClick: () => trackpad("press(4)"),
  scroll: (dy: number) => trackpad(`scroll(${dy})`),
  recenter: () => trackpad("recenter()"),
};

/** The smallest and largest the desktop can be pinched to. */
export const DESKTOP_ZOOM = { min: 0.55, max: 3 };

/** Scales the desktop around its middle; 1 is the fitted size. */
export function desktopZoomScript(scale: number) {
  const clamped = Math.min(DESKTOP_ZOOM.max, Math.max(DESKTOP_ZOOM.min, scale));
  return `(function(s){
  var screen=document.getElementById("screen");
  var canvas=screen&&screen.querySelector("canvas");
  if(!canvas)return;
  canvas.style.transform=s===1?"":"scale("+s+")";
  canvas.style.transformOrigin=s===1?"":"center center";
})(${clamped});true;`;
}

/** Bot tools that use the computer or its browser: off together when bots may not use it. */
export const COMPUTER_BOT_TOOLS = [
  "computer_observe",
  "computer_act",
  "browser_navigate",
  "browser_snapshot",
  "browser_act",
] as const;
