// Standard Gamepad API layout. Keep hardware state separate from keyboard
// state so releasing a button never releases a key held on the keyboard.
(function () {
  const G = window.G, I = G.input;
  const pad = I.pad = { active: false, x: 0, z: 0, rx: 0, ry: 0, held: {}, hits: {} };
  // A virtual XInput pad and its physical DualSense can both be visible.
  // Compare edges per device, so an idle first slot cannot own the menu.
  const history = new Map();
  let index = -1, direction = 0, repeatAt = 0, flick = 0, focused, blocked = false;
  const combat = ['KeyE','Space','KeyR',null,'KeyL','KeyJ','ShiftLeft','KeyK',null,'Escape','ShiftLeft','KeyQ',null,null,'KeyZ','KeyC'];
  const classic = ['interact','dash','flask','nova','nova','attack',null,'bolt','relics','pause'];
  function stick(x=0,y=0) {
    const r = Math.hypot(x,y);
    const gain = r <= 0.18 ? 0 : Math.min(1,(r-0.18)/0.82) / r;
    return [x*gain,y*gain];
  }
  function read(p) {
    const ps = /dualsense|dualshock|054c|playstation|^wireless controller$/i.test(p.id || '');
    const a = p.axes;
    const down = Array.from(p.buttons, b => typeof b === 'number' ? b > 0.5 : b.pressed || b.value > 0.5);
    // Windows DirectInput Sony layout. Never remap a browser-standard pad.
    const rawSony = ps && p.mapping !== 'standard' && a.length >= 6 && down.length >= 12;
    if (rawSony) {
      [down[0],down[1],down[2]] = [down[1],down[2],down[0]];
      down[6] ||= a[3] > 0.5;
      down[7] ||= a[4] > 0.5;
      if (a.length >= 10) {
        const hat = Math.round((a[9]+1)*3.5);
        down[12] = [7,0,1].includes(hat);
        down[13] = [3,4,5].includes(hat);
        down[14] = [5,6,7].includes(hat);
        down[15] = [1,2,3].includes(hat);
      }
    }
    const [x,y] = stick(a[0],a[1]);
    const [rx,ry] = stick(a[2],a[rawSony ? 5 : 3]);
    const old = history.get(p.index);
    const prev = old?.id === p.id ? old : null;
    const hit = down.map((v,k) => v && !prev?.down[k]);
    const motion = Math.max(Math.hypot(x,y), Math.hypot(rx,ry));
    const state = {id:p.id,index:p.index,ps,x,z:-y,rx,ry,down,hit,motion};
    state.priority = hit.some(Boolean) ? 3 : motion > .28 && !(prev?.motion > .28) ? 2 : 0;
    history.set(p.index,state);
    return state;
  }

  pad.status = '按手柄任意键连接';
  function status(value) {
    if (pad.status === value) return;
    pad.status = value;
    G.ui.root?.querySelectorAll('.pad-status').forEach(el => { el.textContent = value; });
  }
  function zero() {
    pad.x = pad.z = pad.rx = pad.ry = 0;
    pad.held = {}; pad.hits = {};
  }
  function active(on) {
    if (on === pad.active) return;
    pad.active = on;
    if (!on) {
      zero();
      if (focused) focused.classList.remove('pad-focus');
      focused = null;
    }
    if (G.ui.root) G.ui.padHints(on);
  }
  function unplug() {
    if (pad.active && !G.ui.blocking() && !G.game.transitioning) {
      if (G.game.state === 'souls') G.souls.pause();
      else if (['run','camp'].includes(G.game.state)) G.ui.showPause();
    }
    active(false);
    history.delete(index); index = -1; flick = direction = 0;
    status('手柄已断开 · 按任意键重连');
  }
  pad.attach = function () {
    window.addEventListener('keydown', () => active(false));
    window.addEventListener('pointerdown', () => active(false));
    window.addEventListener('pointermove', e => {
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 3) active(false);
    });
    window.addEventListener('blur', () => { blocked = true; zero(); });
    const resume = () => { blocked = false; };
    window.addEventListener('focus', resume);
    window.addEventListener('pageshow', resume);
    window.addEventListener('pointerdown', resume);
    window.addEventListener('gamepaddisconnected', e => { if (e.gamepad.index === index) unplug(); });
  };

  function menu(o, held, hit, dt) {
    if (hit[1] || hit[9] || (hit[8] && o.name === 'relics')) {
      if (o.closable) G.ui.close(o);
      return;
    }
    const x = Number(!!held[15])-Number(!!held[14]) || pad.x;
    const y = Number(!!held[13])-Number(!!held[12]) || -pad.z;
    const d = Math.max(Math.abs(x),Math.abs(y)) < 0.5 ? 0
      : Math.abs(x)>Math.abs(y) ? 2*Math.sign(x) : Math.sign(y);
    repeatAt -= dt;
    const move = d && (d !== direction || repeatAt <= 0);
    if (move) repeatAt = direction === d ? 0.14 : 0.38;
    direction = d;
    if (pad.ry) o.panel.scrollTop += pad.ry*dt*550;
    if (!move && !hit[0] && focused && o.panel.contains(focused) && !focused.disabled) return;
    const list = Array.from(o.panel.querySelectorAll('button:enabled, .card:not(.soldout), input:enabled, select:enabled'))
      .filter(node => node.getClientRects().length);
    if (!list.length) return;
    let i = Math.min(o.padIndex || 0, list.length-1), item = list[i];
    const adjust = item.tagName === 'SELECT' || item.type === 'range';
    if (move && Math.abs(d) === 2 && adjust) {
      if (item.tagName === 'SELECT') item.selectedIndex = G.clamp(item.selectedIndex+Math.sign(d),0,item.length-1);
      else if (d>0) item.stepUp(); else item.stepDown();
      item.dispatchEvent(new Event('input',{bubbles:true}));
      item.dispatchEvent(new Event('change',{bubbles:true}));
    } else if (move) {
      i = (i + Math.sign(d) + list.length) % list.length;
      item = list[i];
    }
    o.padIndex = i;
    if (focused !== item) {
      if (focused) focused.classList.remove('pad-focus');
      focused = item; item.classList.add('pad-focus');
      if (move || list.length>1) item.scrollIntoView({block:'nearest',inline:'nearest'});
    }
    if (hit[0] && !adjust) {
      if (item.animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        item.animate([{scale:'1'},{scale:'.96',offset:.32},{scale:'1'}],{duration:145,easing:'ease-out'});
      }
      item.click();
    }
  }

  // Haptics are optional. A denied actuator must never interrupt polling.
  let nextPulse=0;
  pad.rumble = function (weight) {
    if (!pad.active || !G.save.settings.shake || performance.now()<nextPulse) return;
    try {
      const motor=navigator.getGamepads()[index]?.vibrationActuator;
      if (!motor?.playEffect) return;
      nextPulse=performance.now()+70;
      motor.playEffect('dual-rumble',{
        duration:weight===3?104:weight===2?68:32,
        weakMagnitude:.16*weight, strongMagnitude:weight===1?0:.18*weight,
      })?.catch(()=>{});
    } catch { /* Input still works on browsers without haptics access. */ }
  };

  pad.poll = function (dt) {
    zero();
    if (G.TEST || document.hidden) return;
    if (blocked && !document.hasFocus()) { status('点击游戏窗口后按手柄任意键'); return; }
    blocked = false;
    if (!navigator.getGamepads) {
      status('当前窗口不支持手柄 · 请用 Chrome 或 Edge 打开游戏');
      return;
    }
    let pads;
    try { pads = Array.from(navigator.getGamepads()); }
    catch {
      if (index !== -1) unplug();
      status('手柄访问受限 · 请在独立浏览器标签页打开游戏');
      return;
    }
    for (const slot of history.keys()) if (!pads[slot]?.connected) history.delete(slot);
    const devices = pads.filter(p => p?.connected && p.buttons.length >= 1).map(read);
    const current = devices.find(p => p.index === index);
    if (index !== -1 && !current) { unplug(); return; }
    let p = current;
    for (const candidate of devices) {
      if (!p || candidate.priority > p.priority ||
          (!current && !p.priority && !candidate.priority && candidate.motion > p.motion)) p = candidate;
    }
    if (!p) {
      status('点击游戏窗口，按手柄任意键连接');
      return;
    }
    const label = p.ps ? 'PlayStation' : /xbox|xinput/i.test(p.id || '') ? 'Xbox' : '手柄';
    const prefix = label + (devices.length > 1 ? ' #' + (p.index+1) : '');
    if (!current && !p.priority && !p.motion) {
      status(prefix + ' 已连接 · 按任意键启用');
      return;
    }
    const changed = index !== p.index || pad.ps !== p.ps;
    if (changed) {
      direction = flick = 0;
      pad.ps = p.ps;
      index = p.index;
      if (pad.active) G.ui.padHints(true);
    }
    const {down:held,hit} = p;
    if (p.priority || p.motion) {
      if (!pad.active) G.emit('gesture');
      active(true);
    }
    status(prefix + (pad.active ? ' 已启用' : ' 已连接 · 按任意键启用'));
    if (!pad.active) return;
    pad.x = p.x; pad.z = p.z; pad.rx = p.rx; pad.ry = p.ry;
    const o = G.ui.top();
    if (o) {
      menu(o,held,hit,dt);
      zero(); // A closes a dialogue without also interacting with the world
      return;
    }
    direction = 0;
    if (G.game.transitioning) { zero(); return; }
    const souls = G.game.state === 'souls', mapping = souls ? combat : classic;
    mapping.forEach((action,k) => {
      if (!action || !held[k]) return;
      pad.held[action] = true;
      if (hit[k]) pad.hits[action] = true;
    });
    if (hit[9]) pad.hits.pause = true;
    if (souls) {
      if (Math.abs(pad.rx)<0.34) flick = 0;
      if (Math.abs(pad.rx)>0.73 && !flick) {
        flick = Math.sign(pad.rx);
        if (G.player.lock) pad.hits[flick<0 ? 'KeyZ' : 'KeyC'] = true;
      }
    } else if (held[12] || held[13]) I.wheel += (held[12] ? -1 : 1)*dt*5;
  };
})();
