    var cur = null;
    var layers = [];   // index=depth: {el, rows:[{el,item,navigable,hasSub}], active}
    // Single interaction mode — navigation | editor.
    var interactionMode = "navigation";  // "navigation" | "editor"
    var editorCtx = null;                // { depth, rowIdx, row, focusEl }
    var pendingRootFocus = false;        // ContentSized: focus after first placed
    var placedGeometry = null;           // ContentSized CSS-pixel slot geometry
    var submenuPanelSequence = 0;        // monotonic root→host panel state reports
    var submenuPanelOpen = false;        // host confirms that the child HWND is visible
    var uiLocale = "en";                 // host UI language for aria text; refreshed per render
    var hoverIntentTimer = 0;            // 单一 pending 层级变更计时器（高亮不走它）
    var hoverIntentTarget = null;        // pending 目标 {depth,ridx}：供本行 mouseleave 精确取消
    var hoverIntentGeneration = 0;       // render/hide/cleanup 递增：作废上一代菜单的延迟回调
    var keepAliveTimer = 0;
    var itemsByToken = null;
    var sliderDrag = null;
    var hoverAfterPaint = null;

    // 关闭或重建菜单时作废悬停意图并退出编辑态，不抢焦点
    function cleanupMenuInteraction(){
      invalidateHoverIntent();
      hoverAfterPaint=null;
      sliderDrag=null;
      exitEditor(false);
      interactionMode="navigation";
      editorCtx=null;
      pendingRootFocus=false;
    }
    function dismiss(reason){ try{ cleanupMenuInteraction(); if(window.fb2k&&fb2k.invoke) fb2k.invoke("menu.__dismiss",{menuId:(cur&&cur.menuId)||"",reason:reason}); }catch(e){} }
    function select(item){
      if(item._keepOpen===true) cancelHoverIntent();
      else cleanupMenuInteraction();
      try{ if(window.fb2k&&fb2k.invoke) fb2k.invoke("menu.__select",{menuId:(cur&&cur.menuId)||"",token:item._token}); }catch(e){}
    }
    function valueChange(token, value){ try{ if(window.fb2k&&fb2k.invoke) return fb2k.invoke("menu.__valueChanged",{menuId:(cur&&cur.menuId)||"",token:token,value:value}); }catch(e){} }
    function reportSubmenuSurfaceReady(){ try{ if(window.fb2k&&fb2k.invoke) fb2k.invoke("menu.__submenuPanel",{menuId:cur.menuId,ready:true,parentToken:cur.parentToken,panelSequence:cur.panelSequence}); }catch(e){} }
    function clampInt(v,lo,hi){ v=Math.round((+v)||0); if(v<lo)v=lo; if(v>hi)v=hi; return v; }
    function numOr(v,d){ return (typeof v==="number"&&!isNaN(v))?v:d; }
    function attrEsc(s){ return (""+s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }
    function isNormalKind(it){ return !!it && it.type!=="separator" && it.type!=="nowplaying" && it.type!=="rating" && it.type!=="slider" && it.type!=="segmented"; }   // 仅普通/子菜单项参与图标列（富项含 segmented 不参与，镜像 C++ TrayItemKindRendersIcon）
    function isRichKind(k){ return k==="rating"||k==="slider"||k==="segmented"; }

    // Shared hide/show protocol + stable attrs (from menu-overlay-layout.mjs).
    function applyAttrs(el, attrs){
      if(!el||!attrs) return;
      for(var k in attrs){ if(Object.prototype.hasOwnProperty.call(attrs,k)) el.setAttribute(k, attrs[k]); }
    }
    function runProtocol(el, steps){
      if(!el||!steps) return;
      for(var i=0;i<steps.length;i++){
        var s=steps[i];
        if(s.op==="addClass") el.classList.add(s.className);
        else if(s.op==="removeClass") el.classList.remove(s.className);
        else if(s.op==="setProperty") el.style.setProperty(s.name, s.value, s.priority||"");
        else if(s.op==="removeProperty") el.style.removeProperty(s.name);
      }
    }
    function hideMenuEl(el){ runProtocol(el, hideMenuProtocol()); }
    function showMenuEl(el){ runProtocol(el, showMenuProtocol()); }
    function itemZone(it, fallback){ return (it&&it._zone)||fallback||""; }
    function mountHost(){ return document.getElementById("viewport")||document.body; }

    function applyContentSizedGeometry(el, geometry){
      if(!el||!geometry) return;
      el.style.setProperty("left",geometry.left,"important");
      el.style.setProperty("top",geometry.top,"important");
      // 落位后必须显式钉住 width/height 精确填满紧凑窗（缺省 "auto" = 测量期自然尺寸）。
      // 只设 max-* 时内容按自然尺寸渲染，而窗口 = ceil(自然×dpr) 且 scrollWidth 是
      // 整数上取整，1-2px 残差会在右/底露出内容盖不住的裸 DWM 材质带、四角圆角错位
      //（tray zones 嵌套内容的小数布局尤其明显）。
      el.style.setProperty("width",geometry.width||"auto","important");
      el.style.setProperty("height",geometry.height||"auto","important");
      el.style.setProperty("max-width",geometry.maxWidth,"important");
      el.style.setProperty("max-height",geometry.maxHeight,"important");
      el.style.setProperty("min-width","0px","important");
      el.style.setProperty("overflow","auto","important");
    }
    function clearContentSizedGeometry(el){
      if(!el) return;
      el.style.removeProperty("left");
      el.style.removeProperty("top");
      el.style.removeProperty("width");
      el.style.removeProperty("height");
      el.style.removeProperty("max-width");
      el.style.removeProperty("max-height");
      el.style.removeProperty("min-width");
      el.style.removeProperty("overflow");
    }

    function applyPlacedGeometry(ev){
      placedGeometry=normalizePlacedGeometry(ev, window.devicePixelRatio||1);
      if(!placedGeometry) return;
      var viewport=mountHost(), root=document.getElementById("menu");
      if(viewport){ viewport.style.width=placedGeometry.viewportW+"px"; viewport.style.height=placedGeometry.viewportH+"px"; }
      if(root){
        applyContentSizedGeometry(root,{
          left:"0px",top:placedGeometry.rootTop+"px",
          width:placedGeometry.rootSlotW+"px",
          height:(placedGeometry.viewportH-placedGeometry.rootTop)+"px",
          maxWidth:placedGeometry.rootSlotW+"px",
          maxHeight:(placedGeometry.viewportH-placedGeometry.rootTop)+"px"
        });
      }
    }

    function setSubtreeInert(root, inert){
      if(!root) return;
      if(inert){ root.setAttribute("aria-hidden","true"); }
      else { root.removeAttribute("aria-hidden"); }
      var nodes=root.querySelectorAll("*");
      for(var i=0;i<nodes.length;i++){
        if(inert){ nodes[i].setAttribute("tabindex","-1"); }
        else if(nodes[i].getAttribute("data-fb-focusable")==="1"){ /* restored by editor enter */ }
        else { nodes[i].setAttribute("tabindex","-1"); }
      }
    }

    function syncRovingTabindex(depth){
      var L=layers[depth]; if(!L) return;
      for(var i=0;i<L.rows.length;i++){
        var r=L.rows[i]; if(!r||!r.el) continue;
        if(!r.navigable){ r.el.setAttribute("tabindex","-1"); continue; }
        r.el.setAttribute("tabindex", (interactionMode==="navigation" && i===L.active) ? "0" : "-1");
      }
    }

    // 紧凑根窗的子层只用来测量。子菜单在独立窗口的第 0 层接收键盘输入
    function navigationDepth(){
      return cur&&cur.windowModel==="contentSized" ? 0 : layers.length-1;
    }
    function setActive(depth, idx, opts){
      if(depth>navigationDepth()) return;
      opts=opts||{};
      var L=layers[depth]; if(!L) return;
      if(L.active>=0 && L.rows[L.active]) L.rows[L.active].el.classList.remove("active");
      L.active=idx;
      syncRovingTabindex(depth);
      if(idx>=0 && L.rows[idx]){
        var e=L.rows[idx].el; e.classList.add("active");
        try{ e.scrollIntoView({block:"nearest"}); }catch(x){}
        // Pointer hover must not steal keyboard/editor focus.
        if(interactionMode==="navigation" && shouldFocusOnActivate(opts)){
          try{ e.focus({preventScroll:true}); }catch(x2){ try{ e.focus(); }catch(x3){} }
        }
      }
    }
    // 副标题增删后，静止的指针也会触发 mouseenter。等真正移动后再切换高亮和子菜单
    function setActiveFromPointer(depth, idx){
      if(!hoverAfterPaint) setActive(depth, idx, {focus:false});
    }
    window.addEventListener("mousemove", function(e){
      var hover=hoverAfterPaint;
      if(!hover) return;
      hoverAfterPaint=null;
      var row=layers[hover.depth]?.rows[hover.idx];
      if(row && interactionMode!=="editor" && row.el.contains(e.target)){
        setActiveFromPointer(hover.depth,hover.idx);
        applyHoverIntent(hover.depth,hover.idx,!!(row.navigable && row.hasSub));
      }
    },true);
    function firstNav(depth){ var L=layers[depth]; if(!L) return -1; for(var i=0;i<L.rows.length;i++) if(L.rows[i].navigable) return i; return -1; }
    function lastNav(depth){ var L=layers[depth]; if(!L) return -1; for(var i=L.rows.length-1;i>=0;i--) if(L.rows[i].navigable) return i; return -1; }
    function moveActive(depth, dir){
      var L=layers[depth]; if(!L||!L.rows.length) return;
      var n=L.rows.length, i=(L.active<0?(dir>0?-1:0):L.active);
      for(var k=0;k<n;k++){ i=(i+dir+n)%n; if(L.rows[i].navigable){ setActive(depth,i); return; } }
    }
    function closeLayersFrom(depth){
      // 固定窗设计：子菜单收起仅移除其 DOM；窗口不 resize（无闪），无需重测/缩窗。
      if(interactionMode==="editor" && editorCtx && editorCtx.depth>=depth) exitEditor(false);
      for(var i=layers.length-1;i>=depth;i--){ if(i>0 && layers[i] && layers[i].el && layers[i].el.parentNode) layers[i].el.parentNode.removeChild(layers[i].el); }
      if(layers.length>depth) layers.length=depth;
      // Restore parent expanded state.
      if(depth>0){
        var pL=layers[depth-1];
        if(pL){
          for(var ri=0;ri<pL.rows.length;ri++){
            if(pL.rows[ri] && pL.rows[ri].hasSub){
              pL.rows[ri].el.setAttribute("aria-expanded","false");
            }
          }
        }
      }
      if(depth<=1 && cur && cur.windowModel==="contentSized") reportSubmenuPanel(null);
    }

    // ---- 悬停意图（对齐 Windows MenuShowDelay）：行高亮立即，层级变更延迟 ----
    // 代际 = menuId + render 代际计数；延迟回调触发时代际不匹配即作废，防止上一代菜单的回调打进新菜单。
    function hoverIntentToken(){ return ((cur&&cur.menuId)||"")+"#"+hoverIntentGeneration; }
    function hoverIntentDelayMs(){ return resolveMenuShowDelayMs(cur); }   // 宿主缺 menuShowDelayMs（旧宿主）时回退 400
    function cancelHoverIntent(){ if(hoverIntentTimer){ try{ clearTimeout(hoverIntentTimer); }catch(e){} } hoverIntentTimer=0; hoverIntentTarget=null; }
    function cancelHoverIntentFor(depth, ridx){ if(hoverIntentTarget && hoverIntentTarget.depth===depth && hoverIntentTarget.ridx===ridx) cancelHoverIntent(); }
    function invalidateHoverIntent(){ cancelHoverIntent(); hoverIntentGeneration++; }
    function runHoverIntent(depth, ridx, hasSub){
      if(interactionMode==="editor") return;
      var L=layers[depth]; if(!L||!L.rows[ridx]) return;   // 行已随重建消失
      closeLayersFrom(depth+1);
      if(hasSub) openSub(depth, ridx);
    }
    function applyHoverIntent(depth, ridx, hasSub){
      if(hoverAfterPaint){ hoverAfterPaint={depth:depth,idx:ridx}; return; }
      var child=layers[depth+1];
      var openParent=(child&&child.parentRowIdx!=null)?child.parentRowIdx:-1;
      var plan=evaluateHoverIntent({openParentRowIdx:openParent, hoverRowIdx:ridx, hoverHasSub:!!hasSub, delayMs:hoverIntentDelayMs()});
      cancelHoverIntent();
      if(plan.action!=="schedule") return;   // cancel=回到已开子菜单的父行（幂等不重开）；none=无层可关且本行无子菜单
      if(plan.delayMs<=0){ runHoverIntent(depth, ridx, hasSub); return; }   // MenuShowDelay=0 保持即时
      var token=hoverIntentToken();
      hoverIntentTarget={depth:depth, ridx:ridx};
      hoverIntentTimer=setTimeout(function(){
        hoverIntentTimer=0; hoverIntentTarget=null;
        if(token!==hoverIntentToken()) return;   // 代际防护
        runHoverIntent(depth, ridx, hasSub);
      }, plan.delayMs);
    }

    function enterEditor(depth, rowIdx){
      var L=layers[depth]; if(!L||!L.rows[rowIdx]) return;
      var row=L.rows[rowIdx];
      if(!row.navigable || !isRichKind(row.kind) || !row.enterEditor) return;
      interactionMode="editor";
      editorCtx={ depth:depth, rowIdx:rowIdx, row:row };
      row.el.setAttribute("role","none");
      row.el.setAttribute("tabindex","-1");
      if(row.controlRoot) setSubtreeInert(row.controlRoot, false);
      var focusEl=row.enterEditor();
      editorCtx.focusEl=focusEl||null;
      if(focusEl){ try{ focusEl.focus({preventScroll:true}); }catch(x){ try{ focusEl.focus(); }catch(x2){} } }
    }
    function exitEditor(restoreFocus){
      if(interactionMode!=="editor" || !editorCtx) { interactionMode="navigation"; editorCtx=null; return; }
      var row=editorCtx.row;
      if(row && row.exitEditor) row.exitEditor();
      if(row && row.controlRoot) setSubtreeInert(row.controlRoot, true);
      if(row && row.el){
        // Restore navigation role/label.
        if(row.applyNavAria) row.applyNavAria();
      }
      var d=editorCtx.depth, idx=editorCtx.rowIdx;
      interactionMode="navigation";
      editorCtx=null;
      if(restoreFocus!==false) setActive(d, idx, {focus:true});
      else syncRovingTabindex(d);
    }

    function stampItem(el, it, depth, zone){
      applyAttrs(el, buildItemStableAttrs(it, { depth: depth, zone: zone }));
    }
    function stampSep(el, depth, zone, zoneSeparator){
      applyAttrs(el, buildSeparatorStableAttrs({ depth: depth, zone: zone, zoneSeparator: !!zoneSeparator }));
    }

    // ---- 富菜单项构建器（仅根层出现；均 push 一个 row 供键盘导航/active 高亮）----
    function applyDisabledAria(el, en){ if(!en) el.setAttribute("aria-disabled","true"); else el.removeAttribute("aria-disabled"); }

    // 滚轮调值：挂在行元素上（导航态控件子树 inert，事件 target 本就是行）。
    // 编辑态下只接受落在当前编辑行上的滚轮——segmented 的 adjust 会 focus() 目标分段，
    // 跨行触发会让真实焦点与 editorCtx 分裂。不接管时不 preventDefault，菜单照常滚动。
    function attachWheelAdjust(rowEl, row, isInteractive){
      rowEl.addEventListener("wheel", function(e){
        if(interactionMode==="editor" && editorCtx && editorCtx.row!==row) return;
        if(!isInteractive()) return;
        var step=wheelAdjustStep({deltaY:e.deltaY, deltaX:e.deltaX});
        if(step===0) return;
        e.preventDefault();
        row.adjust(step);
      }, {passive:false});
    }

    function buildNowPlaying(menuEl, L, it, en, depth, zone){
      var d=document.createElement("div");
      d.className="fb-item fb-np"+(!en?" disabled":"");
      d.setAttribute("part","item");
      stampItem(d, it, depth, zone);
      d.setAttribute("role","menuitem");
      d.setAttribute("tabindex","-1");
      applyDisabledAria(d, en);
      var cv=document.createElement("div"); cv.className="fb-np-cover"; cv.setAttribute("part","nowplaying-cover"); cv.setAttribute("aria-hidden","true");
      d.appendChild(cv);
      var tx=document.createElement("div"); tx.className="fb-np-text";
      var t=document.createElement("div"); t.className="fb-np-title"; t.setAttribute("part","nowplaying-title"); tx.appendChild(t);
      var sb=null;
      function paint(change){
        if(change && !hoverAfterPaint) hoverAfterPaint={};
        if(!change || "title" in change) t.textContent=it.title||it.label||"";
        if(!change || "subtitle" in change){
          if(it.subtitle){
            if(!sb){ sb=document.createElement("div"); sb.className="fb-np-sub"; sb.setAttribute("part","nowplaying-subtitle"); tx.appendChild(sb); }
            sb.textContent=it.subtitle;
          }else if(sb){ sb.remove(); sb=null; }
        }
        if(!change || "cover" in change){
          var url=nowPlayingCoverUrl(it.cover);
          if(url) cv.style.backgroundImage='url("'+url+'")';
          else{
            cv.style.removeProperty("background-image");
            // 读取属性使 WebView 同步样式，避免空的 style 仍匹配主题的 [style] 选择器
            if(cv.getAttribute("style")==="") cv.removeAttribute("style");
          }
        }
      }
      paint();
      d.appendChild(tx);
      menuEl.appendChild(d);
      var ridx=L.rows.length;
      var row={el:d, item:it, navigable:en, hasSub:false, kind:"nowplaying", zone:zone, applyHostValue:paint};
      L.rows.push(row);
      d.addEventListener("mouseenter", function(){ if(interactionMode==="editor") return; setActiveFromPointer(depth, ridx); applyHoverIntent(depth, ridx, false); });
      d.addEventListener("mouseleave", function(){ cancelHoverIntentFor(depth, ridx); });
      d.addEventListener("click", function(){ if(row.navigable) select(it); });
    }

    function buildRating(menuEl, L, it, en, depth, zone){
      var d=document.createElement("div");
      d.className="fb-item fb-rating"+(!en?" disabled":"");
      d.setAttribute("part","item");
      stampItem(d, it, depth, zone);
      applyDisabledAria(d, en);
      if(it.label){ var lb=document.createElement("span"); lb.className="fb-rating-label"; lb.textContent=it.label; d.appendChild(lb); }
      var box=document.createElement("span"); box.className="fb-stars"; box.setAttribute("part","rating-stars");
      var starCount=ratingStarCount(it);
      var ctl={v:clampInt(it.value,0,starCount)};
      var stars=[];
      // Internal focusable slider control (stars remain visual/pointer only).
      var focusEl=document.createElement("span");
      focusEl.className="fb-rating-control";
      focusEl.setAttribute("role","slider");
      focusEl.setAttribute("aria-valuemin","0");
      focusEl.setAttribute("aria-valuemax", String(starCount));
      focusEl.setAttribute("aria-valuenow", String(ctl.v));
      focusEl.setAttribute("aria-orientation","horizontal");
      focusEl.setAttribute("tabindex","-1");
      focusEl.setAttribute("data-fb-focusable","1");
      function paint(n){
        for(var k=0;k<starCount;k++) stars[k].classList.toggle("on", k<n);
        focusEl.setAttribute("aria-valuenow", String(n));
        if(interactionMode==="navigation") applyNavAria();
      }
      for(var k=0;k<starCount;k++){ (function(k){
        var s=document.createElement("span"); s.className="fb-star"; s.setAttribute("part","rating-star"); s.textContent="\u2605";
        s.setAttribute("aria-hidden","true"); s.setAttribute("tabindex","-1");
        s.addEventListener("mouseenter", function(){ if(en) paint(k+1); });                                  // hover 预览
        s.addEventListener("click", function(ev){ ev.stopPropagation(); if(!en) return; var nv=((k+1)===ctl.v)?0:(k+1); ctl.v=nv; paint(nv); valueChange(it._token, nv); });   // 点同星=清 0
        box.appendChild(s); stars.push(s);
      })(k); }
      box.addEventListener("mouseleave", function(){ paint(ctl.v); });                                       // 移出还原实际值
      box.appendChild(focusEl);
      d.appendChild(box);
      paint(ctl.v);
      menuEl.appendChild(d);
      var ridx=L.rows.length;
      function applyNavAria(){
        d.setAttribute("role","menuitem");
        d.setAttribute("tabindex","-1");
        d.setAttribute("aria-label", buildRichNavAriaLabel({kind:"rating", label:it.label, value:ctl.v, stars:starCount, locale:uiLocale}));
        setSubtreeInert(box, true);
      }
      applyNavAria();
      var row={el:d, item:it, navigable:en, hasSub:false, kind:"rating", zone:zone, controlRoot:box, applyNavAria:applyNavAria,
        adjust:function(delta){ if(!en) return; var nv=clampInt(ctl.v+delta,0,starCount); if(nv!==ctl.v){ ctl.v=nv; paint(nv); valueChange(it._token, nv); } },
        enterEditor:function(){ d.setAttribute("role","none"); d.removeAttribute("aria-label"); setSubtreeInert(box,false); focusEl.setAttribute("tabindex","0"); return focusEl; },
        exitEditor:function(){ focusEl.setAttribute("tabindex","-1"); applyNavAria(); },
        editorKey:function(e){
          if(e.key==="ArrowRight"||e.key==="ArrowUp"){ row.adjust(1); return true; }
          if(e.key==="ArrowLeft"||e.key==="ArrowDown"){ row.adjust(-1); return true; }
          if(e.key==="Home"){ if(ctl.v!==0){ ctl.v=0; paint(0); valueChange(it._token,0); } return true; }
          if(e.key==="End"){ if(ctl.v!==starCount){ ctl.v=starCount; paint(starCount); valueChange(it._token,starCount); } return true; }
          if(e.key==="Escape"||e.key==="Enter"){ exitEditor(true); return true; }
          return false;
        }};
      L.rows.push(row);
      attachWheelAdjust(d, row, function(){ return en; });
      d.addEventListener("mouseenter", function(){ if(interactionMode==="editor") return; setActiveFromPointer(depth, ridx); applyHoverIntent(depth, ridx, false); });
      d.addEventListener("mouseleave", function(){ cancelHoverIntentFor(depth, ridx); });
    }

    function buildSlider(menuEl, L, it, en, depth, zone){
      var norm=normalizeSliderRange(it);
      var mn=norm.min, mx=norm.max, orient=norm.orientation, constant=norm.constant;
      var ctl={v:norm.value};
      var d=document.createElement("div");
      d.className="fb-item fb-slider"+(!en?" disabled":"");
      d.setAttribute("part","item");
      stampItem(d, it, depth, zone);
      d.setAttribute("data-orientation", orient);
      applyDisabledAria(d, en);
      if(it.label){ var lb=document.createElement("span"); lb.className="fb-slider-label"; lb.textContent=it.label; d.appendChild(lb); }
      var track=document.createElement("span"); track.className="fb-slider-track"; track.setAttribute("part","slider-track");
      var fill=document.createElement("span"); fill.className="fb-slider-fill"; track.appendChild(fill);
      var thumb=document.createElement("span"); thumb.className="fb-slider-thumb"; track.appendChild(thumb);
      // Internal focusable slider control.
      var focusEl=document.createElement("span");
      focusEl.className="fb-slider-control";
      focusEl.setAttribute("role","slider");
      focusEl.setAttribute("aria-valuemin", String(mn));
      focusEl.setAttribute("aria-valuemax", String(mx));
      focusEl.setAttribute("aria-valuenow", String(ctl.v));
      focusEl.setAttribute("aria-orientation", orient);
      focusEl.setAttribute("tabindex","-1");
      focusEl.setAttribute("data-fb-focusable","1");
      track.appendChild(focusEl);
      d.appendChild(track);
      var out=document.createElement("span"); out.className="fb-slider-val"; out.setAttribute("part","slider-value"); d.appendChild(out);
      function applyPaintStyles(v){
        var st=sliderPaintStyles({orientation:orient, min:mn, max:mx, value:v});
        fill.style.width=st.fill.width; fill.style.height=st.fill.height;
        fill.style.left=st.fill.left; fill.style.top=st.fill.top; fill.style.bottom=st.fill.bottom;
        thumb.style.left=st.thumb.left; thumb.style.top=st.thumb.top; thumb.style.bottom=st.thumb.bottom;
        out.textContent=""+v;
        focusEl.setAttribute("aria-valuenow", String(v));
        if(!editorCtx || editorCtx.row!==row) updateNavLabel();
      }
      var lastSent=0, pendingValue=null;
      // 拖动时延后重绘，但设备接管音量后，宿主立即停止接受滑块的改值
      function canAdjust(){ return en && !constant && sliderDrag?.rows.get(it._token)?.enabled!==false; }
      function sendValue(v){
        var request=valueChange(it._token,v);
        if(!request || !request.then) return;
        pendingValue=request;
        // 较早一次改值的应答不能解除最后一次提交的保护
        function done(){ if(pendingValue===request) pendingValue=null; }
        request.then(done,done);
      }
      function emit(v, force){
        if(!canAdjust()) return;
        if(!shouldEmitSliderValue({min:mn,max:mx,value:v,previous:NaN}) && !force) return;
        // Always gate constant; for force on same value still emit end value once.
        if(!Number.isFinite(v) || v<mn || v>mx) return;
        var now=Date.now();
        if(shouldThrottleEmit(now, lastSent, force, 50)){
          lastSent=now;
          if(!force && v===ctl._lastEmitted) return;
          ctl._lastEmitted=v;
          sendValue(v);
        }
      }
      function setFromEvent(e, force){
        if(!canAdjust()) return;
        var r=sliderDrag.rect;
        var nv=sliderValueFromPointer({orientation:orient, min:mn, max:mx, clientX:e.clientX, clientY:e.clientY, rect:r});
        if(nv!==ctl.v){ ctl.v=nv; applyPaintStyles(nv); emit(nv, force); }
        else if(force){ emit(nv, true); }
      }
      function ownsDrag(e){ return sliderDrag && sliderDrag.track===track && sliderDrag.pointer===e.pointerId; }
      function finishDrag(e){
        if(!ownsDrag(e)) return;
        var queued=sliderDrag.rows;
        if(e.type==="pointerup") setFromEvent(e,true);
        else emit(ctl.v,true);
        sliderDrag=null;
        try{ track.releasePointerCapture(e.pointerId); }catch(x){}
        if(queued.size) applyTrayRows(queued);
      }
      track.addEventListener("pointerdown", function(e){
        if(!en || constant || sliderDrag) return;
        e.stopPropagation();
        sliderDrag={track:track,pointer:e.pointerId,rect:track.getBoundingClientRect(),rows:new Map()};
        try{ track.setPointerCapture(e.pointerId); }catch(x){}
        setFromEvent(e,false);
      });
      track.addEventListener("pointermove", function(e){ if(ownsDrag(e)) setFromEvent(e,false); });
      track.addEventListener("pointerup", finishDrag);
      track.addEventListener("pointercancel", finishDrag);
      track.addEventListener("lostpointercapture", finishDrag);
      track.addEventListener("click", function(ev){ ev.stopPropagation(); });   // 阻止冒泡到 row（不应选中/关闭）
      applyPaintStyles(ctl.v);
      menuEl.appendChild(d);
      var ridx=L.rows.length;
      var step=sliderStep({min:mn, max:mx, step:it.step});
      function updateNavLabel(){
        d.setAttribute("aria-label", buildRichNavAriaLabel({kind:"slider", label:it.label, value:ctl.v, min:mn, max:mx, locale:uiLocale}));
      }
      function applyNavAria(){
        d.setAttribute("role","menuitem");
        d.setAttribute("tabindex","-1");
        updateNavLabel();
        setSubtreeInert(track, true);
      }
      applyNavAria();
      var row={el:d, item:it, navigable:en, hasSub:false, kind:"slider", zone:zone, controlRoot:track, applyNavAria:applyNavAria,
        applyHostValue:function(){
          var enabled=it.enabled!==false;
          if(en!==enabled){
            en=row.navigable=enabled;
            d.classList.toggle("disabled",!en);
            applyDisabledAria(d,en);
            applyDisabledAria(focusEl,en);
            syncRovingTabindex(depth);
          }
          if(!en) pendingValue=null;
          if(pendingValue){ it.value=ctl.v; return; }
          var next=clampInt(it.value,mn,mx);
          if(next===ctl.v) return;
          ctl.v=next;
          ctl._lastEmitted=undefined;
          applyPaintStyles(ctl.v);
        },
        adjust:function(delta){
          if(!canAdjust()) return;
          var nv=clampInt(ctl.v+delta*step,mn,mx);
          if(nv!==ctl.v){ ctl.v=nv; applyPaintStyles(nv); sendValue(nv); }
        },
        enterEditor:function(){ d.setAttribute("role","none"); d.removeAttribute("aria-label"); setSubtreeInert(track,false); focusEl.setAttribute("tabindex","0"); return focusEl; },
        exitEditor:function(){ focusEl.setAttribute("tabindex","-1"); applyNavAria(); },
        editorKey:function(e){
          if(e.key==="Escape"||e.key==="Enter"){ exitEditor(true); return true; }
          if(!canAdjust()) return (e.key==="ArrowUp"||e.key==="ArrowDown"||e.key==="ArrowLeft"||e.key==="ArrowRight"||e.key==="Home"||e.key==="End");
          var next=applySliderKey({key:e.key, orientation:orient, min:mn, max:mx, value:ctl.v, step:step});
          if(next===ctl.v && e.key!=="Home" && e.key!=="End" && e.key!=="ArrowUp" && e.key!=="ArrowDown" && e.key!=="ArrowLeft" && e.key!=="ArrowRight") return false;
          if(sliderKeyAction(e.key, orient)){
            if(next!==ctl.v){ ctl.v=next; applyPaintStyles(next); sendValue(next); }
            return true;
          }
          return false;
        }};
      L.rows.push(row);
      attachWheelAdjust(d, row, canAdjust);
      d.addEventListener("mouseenter", function(){ if(interactionMode==="editor") return; setActiveFromPointer(depth, ridx); applyHoverIntent(depth, ridx, false); });
      d.addEventListener("mouseleave", function(){ cancelHoverIntentFor(depth, ridx); });
    }

    // segmented 分段单选：读 it.segments（互斥选项），it.value=选中段索引。点启用段→paint+valueChange（走现有 value 通道，不关菜单）；
    // Left/Right 经 row.adjust 移到上/下一个【启用】段并 valueChange（clamp 边界）。index→业务语义由前端映射。
    // Editor 态：选中迁移时同步 roving tabindex + 真实 focus（键盘）；pointer pick 至少同步 tabindex。
    function buildSegmented(menuEl, L, it, en, depth, zone){
      var d=document.createElement("div"); d.className="fb-item fb-seg"+(!en?" disabled":""); d.setAttribute("part","item");
      stampItem(d, it, depth, zone);
      applyDisabledAria(d, en);
      if(it.label){ var lb=document.createElement("span"); lb.className="fb-seg-label"; lb.setAttribute("part","segmented-label"); lb.textContent=it.label; d.appendChild(lb); }
      var grp=document.createElement("span"); grp.className="fb-seg-group"; grp.setAttribute("part","segmented-group");
      grp.setAttribute("role","radiogroup");
      var segs=(it.segments||[]), btns=[]; var ctl={v:(typeof it.value==="number")?it.value:-1};
      function applySegmentPlan(plan, doFocus){
        if(!plan) return;
        for(var k=0;k<btns.length;k++){
          btns[k].classList.toggle("on", plan.ariaChecked[k]==="true");
          btns[k].setAttribute("aria-checked", plan.ariaChecked[k]);
          if(interactionMode==="editor") btns[k].setAttribute("tabindex", plan.tabIndexes[k]);
        }
        if(interactionMode==="editor" && doFocus && plan.focusIndex>=0 && btns[plan.focusIndex]){
          try{ btns[plan.focusIndex].focus({preventScroll:true}); }catch(x){ try{ btns[plan.focusIndex].focus(); }catch(x2){} }
        }
        if(interactionMode==="navigation") applyNavAria();
      }
      function paint(sel){
        var plan=planSegmentedEditorRoving({segments:segs, selectedIndex:sel});
        // paint always updates checked/on; tabindex only in editor (nav uses setSubtreeInert).
        for(var k=0;k<btns.length;k++){
          btns[k].classList.toggle("on", plan.ariaChecked[k]==="true");
          btns[k].setAttribute("aria-checked", plan.ariaChecked[k]);
        }
        if(interactionMode==="navigation") applyNavAria();
      }
      // opts: {focus:true|false} — keyboard paths focus; pointer click syncs tabindex only.
      function pick(idx, opts){
        var s=segs[idx]; if(!en||!s||!isSegmentEnabled(s)) return;
        ctl.v=idx;
        var plan=planSegmentedEditorRoving({segments:segs, selectedIndex:idx});
        if(interactionMode==="editor"){
          applySegmentPlan(plan, !!(opts&&opts.focus));
          // pointer: still sync tabindex even when not focusing outside menu.
          if(!(opts&&opts.focus)){
            for(var k=0;k<btns.length;k++) btns[k].setAttribute("tabindex", plan.tabIndexes[k]);
          }
        } else {
          paint(idx);
        }
        valueChange(it._token, idx);
      }
      for(var i=0;i<segs.length;i++){ (function(c, idx){
        var b=document.createElement("span"); b.className="fb-seg-btn"+((c&&c.enabled===false)?" disabled":""); b.setAttribute("part","segmented-option"); b.title=(c&&c.label)||"";
        b.setAttribute("role","radio");
        b.setAttribute("aria-checked","false");
        b.setAttribute("tabindex","-1");
        b.setAttribute("data-fb-focusable","1");
        if(c&&c.enabled===false) b.setAttribute("aria-disabled","true");
        if(c&&c.iconSvg&&c.iconSvg.content){ mountSanitizedSvgIcon(b, (c.iconSvg.viewBox)||"0 0 24 24", c.iconSvg.content); }
        else { b.textContent=(c&&c.label)||""; }
        b.addEventListener("click", function(ev){ ev.stopPropagation(); pick(idx, {focus:false}); });
        grp.appendChild(b); btns.push(b);
      })(segs[i], i); }
      paint(ctl.v); d.appendChild(grp); menuEl.appendChild(d);
      var ridx=L.rows.length;
      function applyNavAria(){
        d.setAttribute("role","menuitem");
        d.setAttribute("tabindex","-1");
        d.setAttribute("aria-label", buildRichNavAriaLabel({kind:"segmented", label:it.label, value:ctl.v, locale:uiLocale}));
        setSubtreeInert(grp, true);
      }
      applyNavAria();
      var row={el:d, item:it, navigable:en, hasSub:false, kind:"segmented", zone:zone, controlRoot:grp, applyNavAria:applyNavAria,
        adjust:function(delta){
          if(!en) return;
          var plan=planSegmentedEditorAdjust({segments:segs, current:ctl.v, delta:delta});
          if(!plan) return;
          ctl.v=plan.nextIndex;
          if(interactionMode==="editor") applySegmentPlan(plan, true);
          else paint(plan.nextIndex);
          valueChange(it._token, plan.nextIndex);
        },
        enterEditor:function(){
          d.setAttribute("role","none"); d.removeAttribute("aria-label"); setSubtreeInert(grp,false);
          var plan=planSegmentedEditorRoving({segments:segs, selectedIndex:ctl.v});
          for(var k=0;k<btns.length;k++) btns[k].setAttribute("tabindex", plan.tabIndexes[k]);
          return plan.focusIndex>=0?btns[plan.focusIndex]:null;
        },
        exitEditor:function(){ for(var k=0;k<btns.length;k++) btns[k].setAttribute("tabindex","-1"); applyNavAria(); },
        editorKey:function(e){
          if(e.key==="ArrowRight"){ row.adjust(1); return true; }
          if(e.key==="ArrowLeft"){ row.adjust(-1); return true; }
          if(e.key==="Escape"||e.key==="Enter"){ exitEditor(true); return true; }
          return false;
        }};
      L.rows.push(row);
      attachWheelAdjust(d, row, function(){ return en; });
      d.addEventListener("mouseenter", function(){ if(interactionMode==="editor") return; setActiveFromPointer(depth, ridx); applyHoverIntent(depth, ridx, false); });
      d.addEventListener("mouseleave", function(){ cancelHoverIntentFor(depth, ridx); });
    }

    function syncItemIcon(el, it, hasIcons){
      var icon=el.querySelector(".fb-item-ico");
      if(!hasIcons){ if(icon) icon.remove(); return; }
      if(!icon){
        icon=document.createElement("span");
        icon.className="fb-item-ico";
        icon.setAttribute("part","item-icon");
        icon.setAttribute("aria-hidden","true");
        el.prepend(icon);
      }
      icon.textContent="";
      var svg=it&&it.iconSvg;
      if(svg&&svg.content) mountSanitizedSvgIcon(icon,svg.viewBox||"0 0 24 24",svg.content);
    }

    function appendItems(menuEl, L, items, depth, zone, layerHasIcon){
      for(var i=0;i<items.length;i++){
        var it=items[i];
        var z=itemZone(it, zone);
        if(it && it.type==="separator"){
          var s=document.createElement("div"); s.className="fb-sep"; s.setAttribute("part","separator");
          stampSep(s, depth, z, false);
          menuEl.appendChild(s); continue;
        }
        if(it && it.type==="nowplaying"){ buildNowPlaying(menuEl, L, it, !(it.enabled===false), depth, z); continue; }
        if(it && it.type==="rating"){ buildRating(menuEl, L, it, !(it.enabled===false), depth, z); continue; }
        if(it && it.type==="slider"){ buildSlider(menuEl, L, it, !(it.enabled===false), depth, z); continue; }
        if(it && it.type==="segmented"){ buildSegmented(menuEl, L, it, !(it.enabled===false), depth, z); continue; }
        var hasSub=!!(it && it.submenu && it.submenu.length);
        var en=!(it && it.enabled===false);
        var checkable=isExplicitCheckable(it);
        var d=document.createElement("div");
        d.className="fb-item nrm"+(!en?" disabled":"")+(it&&it.checked?" checked":"")+(hasSub?" has-sub":"");
        d.setAttribute("part","item");
        stampItem(d, it, depth, z);
        // ARIA: normal / checkable / submenu. Shared menu.show path benefits.
        var role=resolveNavRowRole({kind:hasSub?"submenu":(it&&it.type)||"normal", checkable:checkable, checked:!!(it&&it.checked)});
        d.setAttribute("role", role);
        d.setAttribute("tabindex","-1");
        applyDisabledAria(d, en);
        if(checkable) d.setAttribute("aria-checked", it&&it.checked?"true":"false");
        if(hasSub){ d.setAttribute("aria-haspopup","menu"); d.setAttribute("aria-expanded","false"); }
        if(layerHasIcon) syncItemIcon(d,it,true);
        var lab=document.createElement("span"); lab.setAttribute("part","item-label"); lab.textContent=(it&&it.label)||""; d.appendChild(lab);
        if(it && typeof it.shortcut==="string" && it.shortcut.trim()){
          var hint=document.createElement("span");
          hint.className="fb-shortcut";
          hint.setAttribute("part","item-shortcut");
          hint.textContent=it.shortcut;
          d.appendChild(hint);
        }
        if(hasSub){ var ar=document.createElement("span"); ar.className="fb-arrow"; ar.setAttribute("part","submenu-arrow"); ar.setAttribute("aria-hidden","true"); ar.textContent="\u25B6"; d.appendChild(ar); }
        menuEl.appendChild(d);
        var row={el:d, item:it, labelEl:lab, navigable:(en&&(hasSub||(it&&it._token))), hasSub:hasSub, zone:z, checkable:checkable};
        var idx=L.rows.length; L.rows.push(row);
        (function(r, ridx){
          r.el.addEventListener("mouseenter", function(){
            if(interactionMode==="editor") return;
            setActiveFromPointer(depth, ridx);                              // 高亮立即（原生手感）
            applyHoverIntent(depth, ridx, !!(r.navigable && r.hasSub));     // 层级变更延迟；回到本项已开子菜单则取消 pending（幂等，bug2 防抖）
          });
          r.el.addEventListener("mouseleave", function(){ cancelHoverIntentFor(depth, ridx); });
          r.el.addEventListener("click", function(){
            if(!r.navigable) return;
            if(r.hasSub){
              cancelHoverIntent();
              // 幂等：本项子菜单已开 → 仅移焦点，不 close→open 拆重建（重复点击
              // 曾致独立子菜单窗闪烁透底，且拆开窗口期的陈旧状态拉取会渲染空窗）。
              if(layers[depth+1] && layers[depth+1].parentRowIdx===ridx){ setActive(depth+1, firstNav(depth+1)); }
              else { closeLayersFrom(depth+1); openSub(depth, ridx); setActive(depth+1, firstNav(depth+1)); }
            }
            else select(r.item);
          });
        })(row, idx);
      }
    }

    function itemsHaveIcon(items){
      for(var hi=0;hi<(items||[]).length;hi++){ var hit=items[hi]; if(isNormalKind(hit)&&hit.iconSvg&&hit.iconSvg.content) return true; }
      return false;
    }

    function buildLayer(menuEl, items, depth, zone){
      var L={el:menuEl, rows:[], active:-1};
      layers[depth]=L; if(layers.length>depth+1) layers.length=depth+1;
      var layerHasIcon=itemsHaveIcon(items);
      if(layerHasIcon) menuEl.classList.add("has-icons");
      appendItems(menuEl, L, items||[], depth, zone, layerHasIcon);
      return L;
    }

    // Zones model: one navigation layer spanning all zones; icon column unified at root.
    function buildZonesRoot(menuEl, zones, depth){
      var L={el:menuEl, rows:[], active:-1};
      layers[depth]=L; if(layers.length>depth+1) layers.length=depth+1;
      var present=[];
      for(var zi=0;zi<(zones||[]).length;zi++){
        var z=zones[zi];
        if(z && z.items && z.items.length) present.push(z);
      }
      var layerHasIcon=false;
      for(var pi=0;pi<present.length;pi++){ if(itemsHaveIcon(present[pi].items)){ layerHasIcon=true; break; } }
      if(layerHasIcon) menuEl.classList.add("has-icons");
      for(var i=0;i<present.length;i++){
        if(i>0){
          var zs=document.createElement("div");
          zs.className="fb-sep fb-zone-separator";
          zs.setAttribute("part","separator");
          // Inter-zone separator inherits the preceding zone.
          var prevZone=present[i-1].id||"";
          stampSep(zs, depth, prevZone, true);
          menuEl.appendChild(zs);
        }
        var zoneId=present[i].id||"top";
        var zoneEl=document.createElement("div");
        zoneEl.className="fb-zone";
        zoneEl.setAttribute("data-zone", zoneId);
        menuEl.appendChild(zoneEl);
        appendItems(zoneEl, L, present[i].items, depth, zoneId, layerHasIcon);
      }
      return L;
    }

    function openSub(parentDepth, rowIdx){
      var L=layers[parentDepth]; if(!L || !L.rows[rowIdx]) return;
      // 幂等：本行子菜单已展开则不拆重建。键盘路径（Enter/ArrowRight 重复触发）
      // 不经 closeLayersFrom 直接调此处，无守卫会堆叠幽灵层；content 模式还会
      // 触发独立子菜单窗整轮 close→open 握手（闪烁透底 + 陈旧拉取渲染空窗）。
      if(layers[parentDepth+1] && layers[parentDepth+1].parentRowIdx===rowIdx) return;
      var content = !!(cur && cur.windowModel==="contentSized");
      if(content && parentDepth>=1) return;   // 内容窗仅 1 层子菜单；2+ 层不展开（深层）
      if(cur && cur.windowModel==="submenu") return;  // independent submenu remains a leaf surface
      if(layers[parentDepth+1]) closeLayersFrom(parentDepth+1);
      var parentEl=L.rows[rowIdx].el; var items=L.rows[rowIdx].item.submenu;
      var parentZone=L.rows[rowIdx].zone||itemZone(L.rows[rowIdx].item, "");
      var parentId=(L.rows[rowIdx].item&&L.rows[rowIdx].item.id)||"";
      var sub=document.createElement("div");
      sub.className="fb-menu fb-submenu fb-hidden";
      sub.setAttribute("part","submenu");
      sub.setAttribute("role","menu");
      sub.setAttribute("data-depth", String(parentDepth+1));
      if(parentId) sub.setAttribute("data-parent-item-id", parentId);
      if(parentZone) sub.setAttribute("data-zone", parentZone);
      sub.addEventListener("mouseenter", function(){ cancelHoverIntent(); });   // 指针进入子菜单面板：取消 pending 层级变更
      // Insert hidden, build content, measure while invisible, position, then show.
      hideMenuEl(sub);
      mountHost().appendChild(sub);
      buildLayer(sub, items, parentDepth+1, parentZone);
      layers[parentDepth+1].parentRowIdx = rowIdx;   // 子菜单归属父项（hover 幂等，bug2）
      parentEl.setAttribute("aria-expanded","true");
      // Temporary measure pass: keep the node invisible to the user, then clear
      // inline display so the final visible state stays CSS-owned.
      // Off-screen measure must not steal focus.
      sub.style.setProperty("visibility","hidden","important");
      sub.style.setProperty("display","block","important");
      var pr=parentEl.getBoundingClientRect(), sw=sub.offsetWidth, sh=sub.offsetHeight;
      if(content){
        // The submenu is rendered by a distinct tight HWND. This temporary DOM
        // node is used only to measure the panel before its native host is
        // positioned; no DWM-backed reservation exists in the root HWND.
        sub.inert=true;
        var geom=placedGeometry||{rootSlotW:pr.right,subSlotW:Math.max(0,window.innerWidth-pr.right),viewportH:window.innerHeight,virtualViewportH:window.innerHeight,virtualRootTop:0};
        var subStyle=visibleSubmenuStyle({rootSlotW:geom.rootSlotW,subSlotW:geom.subSlotW,viewportH:geom.viewportH,parentTop:pr.top,submenuHeight:sh});
        applyContentSizedGeometry(sub,subStyle);
      } else {
        var position=fullscreenSubmenuPlacement({
          parent:pr, submenuWidth:sw, submenuHeight:sh, submenuSide:cur.submenuSide,
          viewportWidth:window.innerWidth, viewportHeight:window.innerHeight
        });
        sub.style.left=position.x+"px"; sub.style.top=position.y+"px";
      }
      sub.style.removeProperty("display");
      sub.style.removeProperty("visibility");
      showMenuEl(sub);
      if(content){
        var virtualPlacement=submenuWindowPlacement({
          rootSlotW:geom.rootSlotW, viewportH:geom.viewportH,
          virtualViewportH:geom.virtualViewportH, virtualRootTop:geom.virtualRootTop,
          parentTop:pr.top, submenuHeight:sh
        });
        var dpr=window.devicePixelRatio||1;
        reportSubmenuPanel({
          x:Math.round(virtualPlacement.x*dpr), y:Math.round(virtualPlacement.y*dpr),
          w:Math.ceil(sw*dpr), h:Math.ceil(virtualPlacement.h*dpr),
          parentToken:(L.rows[rowIdx].item&&L.rows[rowIdx].item._token)||""
        });
      }
    }

    function placeRoot(menuEl, x, y){
      var aw=window.innerWidth, ah=window.innerHeight, mw=menuEl.offsetWidth, mh=menuEl.offsetHeight;
      if(x+mw>aw) x=Math.max(0, aw-mw);
      if(y+mh>ah) y=Math.max(0, ah-mh);
      menuEl.style.left=x+"px"; menuEl.style.top=y+"px";
    }

    function render(st){
      stopKeepAlive();
      itemsByToken=null;
      cur=st;
      cleanupMenuInteraction();
      closeLayersFrom(0); layers.length=0;
      var root=document.getElementById("menu"); root.innerHTML=""; root.classList.remove("in","out","has-icons");
      root.classList.toggle("fb-submenu", !!(st && st.windowModel==="submenu"));
      clearContentSizedGeometry(root);
      placedGeometry=null;
      root.setAttribute("role","menu");
      root.setAttribute("data-depth","0");
      var content = !!(st && st.windowModel==="contentSized");
      var submenuSurface = !!(st && st.windowModel==="submenu");
      // 宿主下发的 UI 语言（源自 C++ utils/I18n.h 的 fb2k UI 语言判定）。
      // 必须在 buildZonesRoot / buildLayer 之前赋值：aria-label 在建行时就生成。
      uiLocale = (st && st.locale === "zh") ? "zh" : "en";
      document.body.classList.toggle("content-sized", content);
      // 紧凑 HWND（contentSized 根窗 / 独立子菜单窗）：阴影交给 DWM 系统投影，CSS 阴影会被贴合内容的窗口裁掉。
      document.documentElement.classList.toggle("fb-content-sized", content||submenuSurface);
      var useZones = !!(st && st.overlayModel==="trayZones" && st.layoutMode==="zones" && st.zones && st.zones.length);
      var hasContent = useZones
        ? st.zones.some(function(z){ return z && z.items && z.items.length; })
        : !!(st && st.items && st.items.length);
      if(!st || !st.visible || !hasContent){ hideMenuEl(root); return; }
      if(useZones) buildZonesRoot(root, st.zones, 0);
      else buildLayer(root, st.items, 0, "");
      // 前端样式接管（S-CSS）：每次 render 覆盖 fb-user 防串味；cssReplace=true 时禁用默认样式（仅留 fb-user+fb-protected）。
      // 务必在 measureAndReport / placeRoot 之前应用，保证测量基于最终样式。
      var userStyle=document.getElementById("fb-user");
      if(userStyle) userStyle.textContent=(st.css||"");
      var defStyle=document.getElementById("fb-default");
      if(defStyle) defStyle.disabled=!!st.cssReplace;
      showMenuEl(root);
      if(content){
        // 内容窗：菜单贴客户区原点；窗口尺寸/定位由 C++ OnContentMeasured 据测量回报完成。
        // Off-screen measure must not steal focus — focus after first placed.
        applyContentSizedGeometry(root,{left:"0px",top:"0px",maxWidth:"none",maxHeight:"none"});
        setActive(0, firstNav(0), {focus:false});
        pendingRootFocus=true;
        measureAndReport();
      } else if(!submenuSurface) {
        var dpr=window.devicePixelRatio||1;   // anchor 为物理像素，转 CSS 像素再定位（高 DPI 修正）
        placeRoot(root, (st.anchorX||0)/dpr, (st.anchorY||0)/dpr);
        setActive(0, firstNav(0));   // WAI-ARIA：菜单打开焦点置首项
      }
      if(submenuSurface){
        // 独立子菜单窗与根窗同则：显式填满紧凑窗，消除自然尺寸与
        // ceil(自然×dpr) 窗口之间的右/底残差带。st.geometry 为物理像素。
        var sg = (st && st.geometry) || null;
        var sdpr = window.devicePixelRatio||1;
        var svw = sg && +sg.viewportW > 0 ? (+sg.viewportW)/sdpr : 0;
        var svh = sg && +sg.viewportH > 0 ? (+sg.viewportH)/sdpr : 0;
        if(svw > 0 && svh > 0){
          var svp = mountHost();
          if(svp){ svp.style.width=svw+"px"; svp.style.height=svh+"px"; }
          applyContentSizedGeometry(root,{
            left:"0px",top:"0px",
            width:svw+"px",height:svh+"px",
            maxWidth:svw+"px",maxHeight:svh+"px"
          });
        }
        setActive(0, firstNav(0), {focus:false});
        reportSubmenuSurfaceReady();
      }
    }

    function reportSubmenuPanel(rect){
      try{
        if(!(window.fb2k&&fb2k.invoke)) return;
        if(!rect) submenuPanelOpen=false;
        var payload={menuId:(cur&&cur.menuId)||"",visible:!!rect,sequence:++submenuPanelSequence};
        if(rect){ payload.x=rect.x; payload.y=rect.y; payload.w=rect.w; payload.h=rect.h; payload.parentToken=rect.parentToken||""; }
        var pending=fb2k.invoke("menu.__submenuPanel",payload);
        if(rect&&pending&&pending.then){ pending.then(function(result){
          if((!result||result.success===false)&&!submenuPanelOpen){ requestAnimationFrame(function(){ reportSubmenuPanel(rect); }); }
        }); }
      }catch(e){}
    }

    function measureElement(el){
      var r=el.getBoundingClientRect();
      // 保留未取整的 CSS 浮点值：物理像素上取整只在 buildMeasurePayload 做一次
      // （ceil(css*dpr)）。此处若先 ceil 一次会双重上取整，125% 缩放下窗口比内容
      // 大出 ~2px，露出内容盖不住的裸 DWM 材质边。scrollWidth/scrollHeight 为整数
      // 下界，仅在内容溢出时接管。
      return {w:Math.max(el.scrollWidth,r.width),h:Math.max(el.scrollHeight,r.height)};
    }

    function measureFirstLevelSubmenus(){
      var out=[];
      var rootLayer=layers[0]; if(!rootLayer) return out;
      for(var i=0;i<rootLayer.rows.length;i++){
        var row=rootLayer.rows[i];
        if(!row||!row.hasSub||!row.item||!row.item.submenu) continue;
        var sub=document.createElement("div");
        sub.className="fb-menu fb-submenu fb-measure-submenu";
        sub.setAttribute("role","menu");
        sub.style.setProperty("position","fixed","important");
        sub.style.setProperty("left","-32000px","important");
        sub.style.setProperty("top","-32000px","important");
        sub.style.setProperty("display","block","important");
        sub.style.setProperty("visibility","hidden","important");
        sub.style.setProperty("max-width","none","important");
        sub.style.setProperty("max-height","none","important");
        mountHost().appendChild(sub);
        var oldLength=layers.length;
        buildLayer(sub,row.item.submenu,1,row.zone||"");
        out.push(measureElement(sub));
        if(sub.parentNode) sub.parentNode.removeChild(sub);
        layers.length=oldLength;
        layers[0]=rootLayer;
      }
      return out;
    }

    // Wait for fonts and two equal animation-frame measurements before reporting
    // actual root + first-level submenu maxima. The host validates all integers
    // before atomically consuming the measure state.
    var _measureRaf=0;
    var _measureGeneration=0;
    function measureAndReport(){
      if(!cur || cur.windowModel!=="contentSized") return;
      if(_measureRaf){ try{ cancelAnimationFrame(_measureRaf); }catch(e){} }
      var generation=++_measureGeneration;
      var begin=function(){
        var previous=null, equalFrames=0;
        function sample(){
          _measureRaf=0;
          if(generation!==_measureGeneration||!cur||cur.windowModel!=="contentSized") return;
          var root=document.getElementById("menu"); if(!root) return;
          var payload=buildMeasurePayload({menuId:(cur&&cur.menuId)||"",root:measureElement(root),submenus:measureFirstLevelSubmenus(),dpr:window.devicePixelRatio||1});
          if(payload.root.w<=0||payload.root.h<=0) return;
          if(sameMeasurePayload(previous,payload)) equalFrames++; else equalFrames=0;
          previous=payload;
          if(equalFrames>=1){
            try{ if(window.fb2k&&fb2k.invoke) fb2k.invoke("menu.__ready",payload); }catch(e){}
            return;
          }
          _measureRaf=requestAnimationFrame(sample);
        }
        _measureRaf=requestAnimationFrame(sample);
      };
      try{
        if(document.fonts&&document.fonts.ready&&document.fonts.ready.then){ document.fonts.ready.then(begin,begin); }
        else begin();
      }catch(e){ begin(); }
    }

    function stopKeepAlive(){
      if(keepAliveTimer) clearInterval(keepAliveTimer);
      keepAliveTimer=0;
    }

    function startKeepAlive(menuId){
      stopKeepAlive();
      // 旧请求的失败回报不能停掉下一份菜单的计时器
      function rejected(){ if(keepAliveTimer===timer) stopKeepAlive(); }
      var timer=setInterval(function(){
        if(keepAliveTimer!==timer) return;
        try{
          fb2k.invoke("menu.__getMenuState",{menuId:menuId,alive:true}).then(function(result){
            if(!result || !result.success) rejected();
          },rejected);
        }catch(e){ rejected(); }
      },10000);
      keepAliveTimer=timer;
    }

    function applyTrayRows(changes){
      if(!itemsByToken) itemsByToken=indexMenuItems(cur);
      // 尚未展开的子菜单也引用这份模型
      changes.forEach(function(change,token){
        var item=itemsByToken.get(token);
        if(!item) return;
        for(var key of ["label","state","iconSvg","checked","enabled","value","title","subtitle","cover"]){
          if(change[key]===null) delete item[key];
          else if(change[key]!==undefined) item[key]=change[key];
        }
      });
      for(var layer of layers){
        var iconsChanged=false;
        for(var row of layer.rows){
          var item=row.item, change=changes.get(item._token);
          if(!change) continue;
          if(row.applyHostValue){ row.applyHostValue(change); continue; }
          if(!row.labelEl) continue;
          if("label" in change) row.labelEl.textContent=item.label;
          if("state" in change){
            if(item.state) row.el.setAttribute("data-state",item.state);
            else row.el.removeAttribute("data-state");
          }
          if("checked" in change){
            row.el.classList.toggle("checked",item.checked);
            row.el.setAttribute("aria-checked",String(item.checked));
          }
          if("iconSvg" in change) iconsChanged=true;
        }
        if(!iconsChanged) continue;
        var hasIcons=layer.rows.some(function(r){ return r.labelEl && r.item.iconSvg && r.item.iconSvg.content; });
        var columnChanged=hasIcons!==layer.el.classList.contains("has-icons");
        layer.el.classList.toggle("has-icons",hasIcons);
        for(var r of layer.rows){
          if(r.labelEl && (columnChanged || changes.has(r.item._token))) syncItemIcon(r.el,r.item,hasIcons);
        }
      }
    }

    function onPlaced(ev){
      if(ev && ev.first===false && Array.isArray(ev.rows) && matchesMenuSurface(cur,ev)){
        // 拖动时冻结布局。曲名和封面可分批到达，逐字段保留最新值
        var changes=sliderDrag ? sliderDrag.rows : new Map();
        for(var row of ev.rows) changes.set(row.token,Object.assign(changes.get(row.token)||{},row));
        if(!sliderDrag) applyTrayRows(changes);
        return;
      }
      // 固定窗设计：窗口不 resize，子菜单无需隐藏淡入；仅首次定位触发入场动画。
      if(ev && ev.first && cur && cur.visible && ev.menuId===cur.menuId){
        applyPlacedGeometry(ev);
        var root=document.getElementById("menu");
        requestAnimationFrame(function(){
          if(!cur || !cur.visible || ev.menuId!==cur.menuId) return;
          root.classList.add("in");
          if(ev.keepAlive===true && cur.surface==="root") startKeepAlive(ev.menuId);
          // ContentSized: real focus only after first visible place.
          if(pendingRootFocus){
            pendingRootFocus=false;
            setActive(0, layers[0]?layers[0].active:firstNav(0), {focus:true});
          }
        });
      }
    }

    // Single window-capture keydown: mode split first, handle once.
    function onKey(e){
      if(!layers.length) return;
      cancelHoverIntent();   // 键盘路径立即执行，作废 pending 悬停意图
      // Editor mode: only editor handler; navigation never sees the same key.
      if(interactionMode==="editor"){
        if(editorCtx && editorCtx.row && editorCtx.row.editorKey){
          if(editorCtx.row.editorKey(e)) e.preventDefault();
        }
        return;
      }
      var depth=navigationDepth(), L=layers[depth]; if(!L) return;
      var r=L.rows[L.active];
      switch(e.key){
        case "ArrowDown": moveActive(depth,1); e.preventDefault(); break;
        case "ArrowUp":   moveActive(depth,-1); e.preventDefault(); break;
        case "Home": { var fi=firstNav(depth); if(fi>=0) setActive(depth,fi); e.preventDefault(); break; }
        case "End":  { var li=lastNav(depth); if(li>=0) setActive(depth,li); e.preventDefault(); break; }
        case "ArrowRight": {
          if(r&&r.navigable&&r.hasSub){ openSub(depth,L.active); setActive(depth+1, firstNav(depth+1)); e.preventDefault(); break; }
          if(r&&isRichKind(r.kind)){ enterEditor(depth, L.active); e.preventDefault(); break; }
          e.preventDefault(); break;
        }
        case "ArrowLeft": {
          var leftAction=resolveMenuArrowLeftAction({windowModel:cur&&cur.windowModel,depth:depth});
          if(leftAction.kind==="dismissSubmenu"){
            // The independent submenu HWND has depth zero. Ask its host to
            // close only this child surface and restore the root parent row.
            dismiss(leftAction.reason);
          } else if(leftAction.kind==="closeLayer"){
            var parentIdx=(layers[depth]&&layers[depth].parentRowIdx!=null)?layers[depth].parentRowIdx:-1;
            closeLayersFrom(depth);
            if(parentIdx>=0) setActive(depth-1, parentIdx, {focus:true});
          }
          e.preventDefault(); break;
        }
        case "Enter": case " ": {
          if(r&&r.navigable){
            if(r.hasSub){ openSub(depth,L.active); setActive(depth+1, firstNav(depth+1)); }
            else if(isRichKind(r.kind)){ enterEditor(depth, L.active); }
            else select(r.item);
          }
          e.preventDefault(); break;
        }
        case "Escape":
          if(depth>0){
            var pIdx=(layers[depth]&&layers[depth].parentRowIdx!=null)?layers[depth].parentRowIdx:-1;
            closeLayersFrom(depth);
            if(pIdx>=0) setActive(depth-1, pIdx, {focus:true});
          } else { dismiss("escape"); }
          e.preventDefault(); break;
        default: break;
      }
    }

    function pull(){ try{ if(window.fb2k&&fb2k.invoke){ var p=fb2k.invoke("menu.__getMenuState"); if(p&&p.then) p.then(render); } }catch(e){} }
    function inMenu(t){ return t && t.closest && t.closest(".fb-menu"); }
    window.addEventListener("mousedown", function(e){ if(!inMenu(e.target)) dismiss("outside"); }, true);
    window.addEventListener("contextmenu", function(e){ e.preventDefault(); if(!inMenu(e.target)) dismiss("outside"); }, true);
    window.addEventListener("keydown", onKey, true);
    if(window.fb2k && fb2k.on){
      fb2k.on("menu:show", pull);
      fb2k.on("menu:__placed", onPlaced);
      fb2k.on("menu:__submenuOpened", function(){ submenuPanelOpen=true; });
      fb2k.on("menu:__submenuVisible", function(){ setActive(0,firstNav(0),{focus:true}); });
      fb2k.on("menu:__submenuClosed", function(){ submenuPanelOpen=false; var parentIdx=(layers[1]&&layers[1].parentRowIdx!=null)?layers[1].parentRowIdx:-1; closeLayersFrom(1); if(parentIdx>=0) setActive(0,parentIdx,{focus:true}); });
      fb2k.on("menu:__hide", function(ev){
        if(!matchesMenuSurface(cur,ev)) return;
        cur.visible=false;
        itemsByToken=null;
        stopKeepAlive();
        cleanupMenuInteraction();
        if(ev.immediate) return;
        var root=document.getElementById("menu");
        if(root){ root.classList.remove("in"); root.classList.add("out"); }
      });
    }
    pull();
