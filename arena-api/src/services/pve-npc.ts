/**
 * @Author: Danson zheng
 * @Date: 2026-08-08
 * @Description: PVE NPC 敌人策略定义 - 10 级递进 Boss 的 bot 代码与按层数选取逻辑（从 pve.ts 拆分，纯数据+纯函数）
 */

/**
 * NPC 敌人策略 — 5级递进难度，每级教授一个核心对战技能
 *
 * L1-2 新兵守卫(boost)   — 教"先瞄准再开枪"（基础）
 * L3-4 精英卫士(shield)  — 教"躲子弹+利用草丛"（闪避）
 * L5-6 骷髅将军(overload) — 教"技能时机+连招"（进攻）
 * L7-8 暗影领主(cloak)   — 教"地形利用+控场"（空间）
 * L9   深渊将军(poison)   — 教"学习Agent模式+反制"（适应）
 * L10  终极BOSS(teleport) — 教"多阶段战斗"（综合）
 */

export const NPC_CODES: Record<number, { name: string; code: string; skill: string }> = {
  // ─── Tier 1: 新兵守卫 L1-2 — 基础：瞄准开枪+追星 ───
  1: {
    name: "新兵守卫",
    skill: "boost",
    code: `function onIdle(me, enemy, game) {
  var mx = me.tank.position[0], my = me.tank.position[1];
  // 🛡️ 安全移动：避开陷阱/水域/墙壁
  function isSafeTile(nx,ny){return nx>=0&&nx<game.map.length&&ny>=0&&ny<game.map[0].length&&game.map[nx][ny]!=='x'&&game.map[nx][ny]!=='~'&&game.map[nx][ny]!=='t';}
  function getSafeDir(){
    var d=me.tank.direction;
    if(d==="right"&&isSafeTile(mx+1,my))return"right";
    if(d==="left"&&isSafeTile(mx-1,my))return"left";
    if(d==="down"&&isSafeTile(mx,my+1))return"down";
    if(d==="up"&&isSafeTile(mx,my-1))return"up";
    var opts=[];if(isSafeTile(mx+1,my))opts.push("right");if(isSafeTile(mx-1,my))opts.push("left");if(isSafeTile(mx,my+1))opts.push("down");if(isSafeTile(mx,my-1))opts.push("up");
    return opts.length>0?opts[Math.floor(Math.random()*opts.length)]:null;
  }
  var safeDir=getSafeDir();
  // 看到敌人 → 先瞄准再开枪（教基础瞄准）
  if (enemy.tank) {
    var ex = enemy.tank.position[0], ey = enemy.tank.position[1];
    var dx = ex - mx, dy = ey - my;
    var facing = me.tank.direction;
    // 轴对齐：先对齐差值大的轴
    if (Math.abs(dx) > Math.abs(dy)) {
      if (dx > 0 && facing !== "right") { me.turn("right"); return; }
      if (dx < 0 && facing !== "left")  { me.turn("left"); return; }
    } else {
      if (dy > 0 && facing !== "down")  { me.turn("down"); return; }
      if (dy < 0 && facing !== "up")    { me.turn("up"); return; }
    }
    // 已经对准 → 开火
    if ((dx > 0 && facing === "right") || (dx < 0 && facing === "left") ||
        (dy > 0 && facing === "down")  || (dy < 0 && facing === "up")) {
      me.fire();
      if(Math.random()<0.2)me.speak("发现敌人！开火！");
    }
    return;
  }
  // 追星
  if (game.star) {
    var sx = game.star[0], sy = game.star[1];
    if (Math.abs(sx - mx) > Math.abs(sy - my)) {
      if (sx > mx && me.tank.direction !== "right") me.turn("right");
      else if (sx < mx && me.tank.direction !== "left") me.turn("left");
    } else {
      if (sy > my && me.tank.direction !== "down") me.turn("down");
      else if (sy < my && me.tank.direction !== "up") me.turn("up");
    }
    if(safeDir){if(me.tank.direction!==safeDir)me.turn(safeDir);me.go();}else{me.go();}
    return;
  }
  // 探索
  if (mx < 5) { if (me.tank.direction !== "right") me.turn("right"); }
  else { if (me.tank.direction !== "left") me.turn("left"); }
  if(safeDir){if(me.tank.direction!==safeDir)me.turn(safeDir);me.go();}else{me.go();}
}`,
  },

  // ─── Tier 2: 精英卫士 L3-4 — 闪避：躲子弹+利用草丛+护盾时机 ───
  3: {
    name: "精英卫士",
    skill: "shield",
    code: `function onIdle(me, enemy, game) {
  var mx = me.tank.position[0], my = me.tank.position[1];
  // 🔥 护盾时机：敌人子弹靠近时开盾
  if (me.skill && me.skill.remainingCooldownFrames === 0 && enemy.bullet) {
    var bx = enemy.bullet.position[0], by = enemy.bullet.position[1];
    if (Math.abs(bx - mx) + Math.abs(by - my) <= 3) { me.shield(); return; }
  }
  // 🔥 紧急闪避：敌人子弹2格内 → 垂直方向躲
  if (enemy.bullet) {
    var bx2 = enemy.bullet.position[0], by2 = enemy.bullet.position[1];
    if (Math.abs(bx2 - mx) + Math.abs(by2 - my) <= 2) {
      if (me.tank.direction === "up" || me.tank.direction === "down") {
        me.turn("right");
      } else { me.turn("up"); }
      me.go();
      return;
    }
  }
  // 🔥 利用草丛隐蔽：不在草丛中时向最近的草丛移动
  if (game.map[mx][my] !== "o") {
    for (var x = 0; x < game.map.length; x++) {
      for (var y = 0; y < game.map[0].length; y++) {
        if (game.map[x][y] === "o" && Math.abs(x - mx) + Math.abs(y - my) <= 5) {
          if (x > mx && me.tank.direction !== "right") me.turn("right");
          else if (x < mx && me.tank.direction !== "left") me.turn("left");
          else if (y > my && me.tank.direction !== "down") me.turn("down");
          else if (y < my && me.tank.direction !== "up") me.turn("up");
          me.go();
          return;
        }
      }
    }
  }
  // 敌人可见 → 瞄准开枪
  if (enemy.tank) {
    var ex = enemy.tank.position[0], ey = enemy.tank.position[1];
    var dx = ex - mx, dy = ey - my, f = me.tank.direction;
    if (Math.abs(dx) > Math.abs(dy)) {
      if (dx > 0 && f !== "right") { me.turn("right"); return; }
      if (dx < 0 && f !== "left")  { me.turn("left"); return; }
    } else {
      if (dy > 0 && f !== "down")  { me.turn("down"); return; }
      if (dy < 0 && f !== "up")    { me.turn("up"); return; }
    }
    if ((dx > 0 && f === "right") || (dx < 0 && f === "left") ||
        (dy > 0 && f === "down")  || (dy < 0 && f === "up")) {
      me.fire();
    }
    return;
  }
  // 追星
  if (game.star) {
    var sx = game.star[0], sy = game.star[1];
    if (Math.abs(sx - mx) > Math.abs(sy - my)) {
      if (sx > mx && me.tank.direction !== "right") me.turn("right");
      else if (sx < mx && me.tank.direction !== "left") me.turn("left");
    } else {
      if (sy > my && me.tank.direction !== "down") me.turn("down");
      else if (sy < my && me.tank.direction !== "up") me.turn("up");
    }
    me.go();
    return;
  }
  me.go();
}`,
  },

  // ─── Tier 3: 骷髅将军 L5-6 — 进攻：技能连招+追踪击杀 ───
  5: {
    name: "骷髅将军",
    skill: "overload",
    code: `function onIdle(me, enemy, game) {
  var mx = me.tank.position[0], my = me.tank.position[1];
  // 🔥 进攻型：看到敌人就压上
  if (enemy.tank) {
    var ex = enemy.tank.position[0], ey = enemy.tank.position[1];
    var dx = ex - mx, dy = ey - my;
    var dist = Math.abs(dx) + Math.abs(dy);
    var f = me.tank.direction;
    // overload 技能连招：先开过载，再双发
    if (me.skill && me.skill.remainingCooldownFrames === 0 && dist <= 5) {
      me.overload();
      return;
    }
    // 躲子弹（保留一定生存能力）
    if (enemy.bullet) {
      var bx = enemy.bullet.position[0], by = enemy.bullet.position[1];
      if (Math.abs(bx - mx) + Math.abs(by - my) <= 2) {
        if (f === "up" || f === "down") me.turn("right");
        else me.turn("up");
        me.go();
        return;
      }
    }
    // 轴对齐瞄准
    if (Math.abs(dx) > Math.abs(dy)) {
      if (dx > 0 && f !== "right") { me.turn("right"); return; }
      if (dx < 0 && f !== "left")  { me.turn("left"); return; }
    } else {
      if (dy > 0 && f !== "down")  { me.turn("down"); return; }
      if (dy < 0 && f !== "up")    { me.turn("up"); return; }
    }
    // 对准后：过载状态下双发
    if ((dx > 0 && f === "right") || (dx < 0 && f === "left") ||
        (dy > 0 && f === "down")  || (dy < 0 && f === "up")) {
      me.fire();
      // 靠近敌人施压
      if (dist > 3) { me.go(); }
    }
    return;
  }
  // 追星+开火（边吃星边清场）
  if (game.star) {
    var sx = game.star[0], sy = game.star[1];
    if (Math.abs(sx - mx) > Math.abs(sy - my)) {
      if (sx > mx && me.tank.direction !== "right") me.turn("right");
      else if (sx < mx && me.tank.direction !== "left") me.turn("left");
    } else {
      if (sy > my && me.tank.direction !== "down") me.turn("down");
      else if (sy < my && me.tank.direction !== "up") me.turn("up");
    }
    me.go();
    return;
  }
  me.go();
}`,
  },

  // ─── 🟠 L6 铁壁守卫(重困难) — freeze防守反击 ───
  6: {
    name: "铁壁守卫",
    skill: "freeze",
    code: "function onIdle(m,e,g){var x=m.tank.position[0],y=m.tank.position[1];if(m.skill&&m.skill.remainingCooldownFrames===0&&e.tank){var d=Math.abs(e.tank.position[0]-x)+Math.abs(e.tank.position[1]-y);if(d<=4){m.speak('Freeze!');m.freeze();return}}if(e.bullet){var bx=e.bullet.position[0],by=e.bullet.position[1];if(Math.abs(bx-x)+Math.abs(by-y)<=2){if(m.tank.direction==='up'||m.tank.direction==='down')m.turn('right');else m.turn('up');m.go();return}}if(e.tank){var ex=e.tank.position[0],ey=e.tank.position[1],dx=ex-x,dy=ey-y,f=m.tank.direction;if(Math.abs(dx)>Math.abs(dy)){if(dx>0&&f!=='right'){m.turn('right');return}if(dx<0&&f!=='left'){m.turn('left');return}}else{if(dy>0&&f!=='down'){m.turn('down');return}if(dy<0&&f!=='up'){m.turn('up');return}}if((dx>0&&f==='right')||(dx<0&&f==='left')||(dy>0&&f==='down')||(dy<0&&f==='up'))m.fire();return}if(g.star){var sx=g.star[0],sy=g.star[1];if(sx>x&&m.tank.direction!=='right')m.turn('right');else if(sx<x&&m.tank.direction!=='left')m.turn('left');m.go()}}",
  },

  // ─── Tier 4: 暗影领主 L7-8 — 空间：地形利用+隐身战术+炸弹控场 ───
  7: {
    name: "暗影领主",
    skill: "cloak",
    code: `function onIdle(me, enemy, game) {
  var mx = me.tank.position[0], my = me.tank.position[1];
  // 🔥 BFS寻路: 避开墙x/水~/陷阱t，返回下一步坐标
  function bfsStep(tx,ty){
    var W=game.map.length,H=game.map[0].length;
    var q=[[mx,my,null,null]],head=0,vis={};
    vis[mx+','+my]=1;
    while(head<q.length&&head<W*H*2){
      var c=q[head++],cx=c[0],cy=c[1];
      if(cx===tx&&cy===ty)return c[2]!=null?[c[2],c[3]]:null;
      var n=[[cx+1,cy],[cx-1,cy],[cx,cy+1],[cx,cy-1]];
      for(var i=0;i<4;i++){
        var nx=n[i][0],ny=n[i][1],k=nx+','+ny;
        if(nx>=0&&nx<W&&ny>=0&&ny<H&&!vis[k]&&game.map[nx][ny]!=='x'&&game.map[nx][ny]!=='~'&&game.map[nx][ny]!=='t'){
          vis[k]=1;var fs=c[2]!=null?[c[2],c[3]]:[nx,ny];
          q.push([nx,ny,fs[0],fs[1]]);
        }
      }
    }
    return null;
  }
  function moveTo(next){if(!next)return false;
    if(next[0]>mx&&me.tank.direction!=="right")me.turn("right");
    else if(next[0]<mx&&me.tank.direction!=="left")me.turn("left");
    else if(next[1]>my&&me.tank.direction!=="down")me.turn("down");
    else if(next[1]<my&&me.tank.direction!=="up")me.turn("up");
    else{me.go();}return true;
  }
  // 🔥 地形感知：躲避陷阱和水域
  var safeTiles = [];
  if (mx > 0 && game.map[mx-1][my] !== "x" && game.map[mx-1][my] !== "~" && game.map[mx-1][my] !== "t")
    safeTiles.push("left");
  if (mx < game.map.length-1 && game.map[mx+1][my] !== "x" && game.map[mx+1][my] !== "~" && game.map[mx+1][my] !== "t")
    safeTiles.push("right");
  if (my > 0 && game.map[mx][my-1] !== "x" && game.map[mx][my-1] !== "~" && game.map[mx][my-1] !== "t")
    safeTiles.push("up");
  if (my < game.map[0].length-1 && game.map[mx][my+1] !== "x" && game.map[mx][my+1] !== "~" && game.map[mx][my+1] !== "t")
    safeTiles.push("down");
  // 🔥 隐身战术：隐身时BFS绕后
  if (me.skill && me.skill.remainingCooldownFrames === 0 && enemy.tank && me.status && !me.status.cloak) {
    me.cloak();
    return;
  }
  if (enemy.tank) {
    var ex = enemy.tank.position[0], ey = enemy.tank.position[1];
    var dx = ex - mx, dy = ey - my;
    var dist = Math.abs(dx) + Math.abs(dy);
    var f = me.tank.direction;
    // 隐身时BFS绕到敌人背后
    if (me.status && me.status.cloak) {
      // 计算敌人背后位置
      var behindX = ex + (dx > 0 ? 2 : dx < 0 ? -2 : 0);
      var behindY = ey + (dy > 0 ? 2 : dy < 0 ? -2 : 0);
      if (behindX >= 0 && behindX < game.map.length && behindY >= 0 && behindY < game.map[0].length) {
        var nxt = bfsStep(behindX, behindY);
        if (nxt) { moveTo(nxt); return; }
      }
      // BFS失败 → 兜底安全方向
      if (safeTiles.length > 0) {
        var behind = safeTiles[Math.floor(Math.random() * safeTiles.length)];
        if (behind === "right" && f !== "right") me.turn("right");
        else if (behind === "left" && f !== "left") me.turn("left");
        else if (behind === "down" && f !== "down") me.turn("down");
        else if (behind === "up" && f !== "up") me.turn("up");
        me.go();
        return;
      }
    }
    // 躲子弹
    if (enemy.bullet) {
      var bx = enemy.bullet.position[0], by = enemy.bullet.position[1];
      if (Math.abs(bx - mx) + Math.abs(by - my) <= 3 && safeTiles.length > 0) {
        if (f === "right" && safeTiles.indexOf("up") >= 0) me.turn("up");
        else if (f === "up" && safeTiles.indexOf("left") >= 0) me.turn("left");
        else me.turn(safeTiles[0] === "left" || safeTiles[0] === "right" ? "right" : "down");
        me.go();
        return;
      }
    }
    // 瞄准开枪
    if (Math.abs(dx) > Math.abs(dy)) {
      if (dx > 0 && f !== "right") { me.turn("right"); return; }
      if (dx < 0 && f !== "left")  { me.turn("left"); return; }
    } else {
      if (dy > 0 && f !== "down")  { me.turn("down"); return; }
      if (dy < 0 && f !== "up")    { me.turn("up"); return; }
    }
    if ((dx > 0 && f === "right") || (dx < 0 && f === "left") ||
        (dy > 0 && f === "down")  || (dy < 0 && f === "up")) {
      me.fire();
      // 远距离用炸弹控场
      if (dist > 4 && Math.random() > 0.7) { me.throwBomb(); }
    }
    return;
  }
  // 🔥 BFS控星（智能绕墙）
  if (game.star) {
    var nxt = bfsStep(game.star[0], game.star[1]);
    if (nxt) { moveTo(nxt); return; }
    // BFS失败 → 贪心兜底
    var sx = game.star[0], sy = game.star[1];
    if (Math.abs(sx - mx) > Math.abs(sy - my)) {
      if (sx > mx && me.tank.direction !== "right") me.turn("right");
      else if (sx < mx && me.tank.direction !== "left") me.turn("left");
    } else {
      if (sy > my && me.tank.direction !== "down") me.turn("down");
      else if (sy < my && me.tank.direction !== "up") me.turn("up");
    }
    me.go();
    return;
  }
  if (safeTiles.length > 0) {
    if (me.tank.direction === "right" && safeTiles.indexOf("right") < 0) me.turn("left");
    me.go();
  }
}`,
  },

  // ─── Tier 5: 深渊将军 L9 — 适应：学习Agent模式+动态反制 ───
  9: {
    name: "深渊将军",
    skill: "poison",
    code: `function onIdle(me, enemy, game) {
  // 🔥 状态记忆（用me._state跨帧持久化，引擎只持久_state）—— 学习Agent行为模式
  if (!me._state._mem) { me._state._mem = { agentShots: 0, agentStars: 0, agentMoves: 0, agentDodges: 0, phase: "observe", lastStar: null, obsFrames: 0, _hadBullet: false }; }
  var mem = me._state._mem;
  var mx = me.tank.position[0], my = me.tank.position[1];
  // 🔥 观察阶段：前60帧收集Agent行为数据（用me._state持久化计数器）
  if (mem.phase === "observe") {
    mem.obsFrames++;
    if (enemy.tank){
      // 🔥 检测子弹出现瞬间（从无到有=一次射击），避免子弹飞行过快导致的漏记
      var hasBullet = !!enemy.bullet;
      if (hasBullet && !mem._hadBullet) mem.agentShots++;
      mem._hadBullet = hasBullet;
      // 检测对手是否在闪避（频繁改变位置=高移动性Agent）
      var prevPos = mem._lastEnemyPos;
      if (prevPos && (enemy.tank.position[0] !== prevPos[0] || enemy.tank.position[1] !== prevPos[1])) {
        mem.agentMoves++;
        // 检测闪避模式：有子弹时对手仍在移动 = 主动闪避
        if (enemy.bullet) mem.agentDodges++;
      }
      mem._lastEnemyPos = [enemy.tank.position[0], enemy.tank.position[1]];
    } else {
      mem._hadBullet = false; // 敌人不可见时重置
    }
    if (game.star && game.star[0] !== (mem.lastStar ? mem.lastStar[0] : -1)) {
      mem.agentStars++;
      mem.lastStar = [game.star[0], game.star[1]];
    }
    if (mem.obsFrames >= 60) {
      // 🔥 分析阶段：根据多维数据选择反制策略
      if (mem.agentDodges > 10) mem.phase = "dodge";          // 高闪避 → 主动闪避流
      else if (mem.agentShots > 20) mem.phase = "dodge";      // 高火力 → 闪避流
      else if (mem.agentStars > 10) mem.phase = "camp";       // 高吃星 → 蹲星流
      else if (mem.agentMoves > 40) mem.phase = "chase";      // 高移动 → 拉扯消耗
      else if (mem.agentShots < 5 && mem.agentMoves < 15) mem.phase = "rush"; // 被动防守 → 突进
      else mem.phase = "dodge";                                // 均衡 → 闪避主守
    }
  }
  // 🔥 毒技能：近距离施压
  if (me.skill && me.skill.remainingCooldownFrames === 0 && enemy.tank) {
    var dist = Math.abs(enemy.tank.position[0] - mx) + Math.abs(enemy.tank.position[1] - my);
    if (dist <= 4) { me.poison(); return; }
  }
  // 闪避流：主动躲子弹+保持距离
  if (mem.phase === "dodge" && enemy.tank) {
    if (enemy.bullet) {
      var bx = enemy.bullet.position[0], by = enemy.bullet.position[1];
      if (Math.abs(bx - mx) + Math.abs(by - my) <= 3) {
        if (me.tank.direction === "up" || me.tank.direction === "down") me.turn("right");
        else me.turn("up");
        me.go(); return;
      }
    }
    // 保持中距离
    var d = Math.abs(enemy.tank.position[0] - mx) + Math.abs(enemy.tank.position[1] - my);
    if (d < 4) { me.turn("left"); me.go(); return; }
  }
  // 蹲星流：守星点伏击
  if (mem.phase === "camp" && game.star) {
    var sx = game.star[0], sy = game.star[1];
    if (Math.abs(sx - mx) + Math.abs(sy - my) > 2) {
      if (sx > mx && me.tank.direction !== "right") me.turn("right");
      else if (sx < mx && me.tank.direction !== "left") me.turn("left");
      me.go(); return;
    }
    // 到了星点 → 等待伏击
    if (enemy.tank) {
      var ed = Math.abs(enemy.tank.position[0] - mx) + Math.abs(enemy.tank.position[1] - my);
      if (ed <= 3) { me.fire(); }
    }
    return;
  }
  // 拉扯流：利用地形绕圈
  if (mem.phase === "chase" && enemy.tank) {
    me.turn("right"); me.go(); return;
  }
  // 通用瞄准+开枪
  if (enemy.tank) {
    var ex = enemy.tank.position[0], ey = enemy.tank.position[1];
    var dx = ex - mx, dy = ey - my, f = me.tank.direction;
    if (Math.abs(dx) > Math.abs(dy)) {
      if (dx > 0 && f !== "right") { me.turn("right"); return; }
      if (dx < 0 && f !== "left")  { me.turn("left"); return; }
    } else {
      if (dy > 0 && f !== "down")  { me.turn("down"); return; }
      if (dy < 0 && f !== "up")    { me.turn("up"); return; }
    }
    if ((dx > 0 && f === "right") || (dx < 0 && f === "left") ||
        (dy > 0 && f === "down")  || (dy < 0 && f === "up")) {
      me.fire();
    }
    return;
  }
  if (game.star) {
    var gsx = game.star[0], gsy = game.star[1];
    if (gsx > mx && me.tank.direction !== "right") me.turn("right");
    else if (gsx < mx && me.tank.direction !== "left") me.turn("left");
    me.go();
  }
}`,
  },

  // ─── Tier 6: 终极BOSS L10 — 综合：三阶段战斗 ───
  10: {
    name: "终极BOSS·混沌之主",
    skill: "teleport",
    code: `function onIdle(me, enemy, game) {
  var mx = me.tank.position[0], my = me.tank.position[1];
  // 🔥 三阶段战斗 — 使用me._state跨帧持久化（引擎只持久_state，不用game.frame避免帧偏移）
  if (!me._state._boss) me._state._boss = { ownFrame: 0 };
  me._state._boss.ownFrame++;
  var f = me._state._boss.ownFrame;
  var phase = f < 150 ? 1 : f < 300 ? 2 : 3;
  // === 阶段1 (0-150): 狂暴进攻 — 技能全开+追击 ===
  if (phase === 1) {
    if (enemy.tank) {
      var ex = enemy.tank.position[0], ey = enemy.tank.position[1];
      var dx = ex - mx, dy = ey - my;
      var dist = Math.abs(dx) + Math.abs(dy);
      var f = me.tank.direction;
      // 传送追击：贴脸后给fireLocked(不能开火)，但阶段1主要用传送压迫
      if (me.skill && me.skill.remainingCooldownFrames === 0 && dist > 4) {
        var tx = ex + (ex > mx ? -1 : 1);
        var ty = ey;
        if (tx >= 0 && tx < game.map.length && game.map[tx][ty] !== "x" && game.map[tx][ty] !== "~") {
          me.teleport(tx, ty); return;
        }
      }
      // 瞄准连射
      if (Math.abs(dx) > Math.abs(dy)) {
        if (dx > 0 && f !== "right") { me.turn("right"); return; }
        if (dx < 0 && f !== "left")  { me.turn("left"); return; }
      } else {
        if (dy > 0 && f !== "down")  { me.turn("down"); return; }
        if (dy < 0 && f !== "up")    { me.turn("up"); return; }
      }
      if ((dx > 0 && f === "right") || (dx < 0 && f === "left") ||
          (dy > 0 && f === "down")  || (dy < 0 && f === "up")) {
        me.fire();
        if (dist > 2) me.go(); // 逼近
      }
      return;
    }
  }
  // === 阶段2 (150-300): 防守反击 — 控星+炸弹+撤退 ===
  if (phase === 2) {
    // 优先吃星压制分数
    if (game.star) {
      var sx = game.star[0], sy = game.star[1];
      var sdx = sx - mx, sdy = sy - my;
      if (Math.abs(sdx) > Math.abs(sdy)) {
        if (sdx > 0 && me.tank.direction !== "right") me.turn("right");
        else if (sdx < 0 && me.tank.direction !== "left") me.turn("left");
      } else {
        if (sdy > 0 && me.tank.direction !== "down") me.turn("down");
        else if (sdy < 0 && me.tank.direction !== "up") me.turn("up");
      }
      me.go();
      // 炸弹封路：在身后丢炸弹阻止追击
      if (Math.random() > 0.6) me.throwBomb();
      return;
    }
    // 敌人靠近 → 传送撤退到远处
    if (enemy.tank && me.skill && me.skill.remainingCooldownFrames === 0) {
      var ed = Math.abs(enemy.tank.position[0] - mx) + Math.abs(enemy.tank.position[1] - my);
      if (ed <= 3) {
        var rx = Math.floor(Math.random() * (game.map.length - 2)) + 1;
        var ry = Math.floor(Math.random() * (game.map[0].length - 2)) + 1;
        if (game.map[rx][ry] !== "x" && game.map[rx][ry] !== "~") {
          me.teleport(rx, ry); return;
        }
      }
    }
  }
  // === 阶段3 (300+): 均衡决战 — 综合所有能力 ===
  if (phase === 3) {
    if (enemy.tank) {
      var ex3 = enemy.tank.position[0], ey3 = enemy.tank.position[1];
      var dx3 = ex3 - mx, dy3 = ey3 - my;
      var dist3 = Math.abs(dx3) + Math.abs(dy3);
      var f3 = me.tank.direction;
      // 躲子弹
      if (enemy.bullet) {
        var bx3 = enemy.bullet.position[0], by3 = enemy.bullet.position[1];
        if (Math.abs(bx3 - mx) + Math.abs(by3 - my) <= 2) {
          if (f3 === "up" || f3 === "down") me.turn("right");
          else me.turn("up");
          me.go(); return;
        }
      }
      // 传送绕后
      if (me.skill && me.skill.remainingCooldownFrames === 0 && dist3 > 3) {
        var behindX = ex3 + (ex3 > mx ? 2 : -2);
        var behindY = ey3;
        if (behindX >= 0 && behindX < game.map.length &&
            game.map[behindX] && game.map[behindX][behindY] !== "x") {
          me.teleport(behindX, behindY); return;
        }
      }
      // 瞄准+开枪+炸弹
      if (Math.abs(dx3) > Math.abs(dy3)) {
        if (dx3 > 0 && f3 !== "right") { me.turn("right"); return; }
        if (dx3 < 0 && f3 !== "left")  { me.turn("left"); return; }
      } else {
        if (dy3 > 0 && f3 !== "down")  { me.turn("down"); return; }
        if (dy3 < 0 && f3 !== "up")    { me.turn("up"); return; }
      }
      if ((dx3 > 0 && f3 === "right") || (dx3 < 0 && f3 === "left") ||
          (dy3 > 0 && f3 === "down")  || (dy3 < 0 && f3 === "up")) {
        me.fire();
        if (dist3 > 2) me.go();
      }
      // 随机炸弹封路
      if (Math.random() > 0.8) me.throwBomb();
      return;
    }
  }
  // 没敌人时追星
  if (game.star) {
    var gx = game.star[0], gy = game.star[1];
    if (gx > mx && me.tank.direction !== "right") me.turn("right");
    else if (gx < mx && me.tank.direction !== "left") me.turn("left");
    me.go();
    return;
  }
  me.go();
}`,
  },
};

export function getNPCForLevel(level: number) {
  // 🔥 三级难度: L1-3中困难 L4-6重困难 L7-10极难
  if (level >= 10) return NPC_CODES[10];   // L10 终极BOSS(极难)
  if (level >= 8)  return NPC_CODES[7];    // L8-9 暗影领主(极难)
  if (level === 7) return NPC_CODES[7];    // L7 暗影领主
  if (level === 6) return NPC_CODES[6];    // L6 铁壁守卫(重困难)
  if (level === 5) return NPC_CODES[5];    // L5 骷髅将军(重困难)
  if (level === 4) return NPC_CODES[3];    // L4 精英卫士(重困难)
  if (level === 3) return NPC_CODES[3];    // L3 精英卫士(中困难)
  return NPC_CODES[1]; // L1-2 新兵守卫(中困难)
}
