/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Update: 2026-06-29 — 地牢地图引擎集成+Boss选择修复+道具starBonus生效+double道具实现
 * @Description: PVE搜打撤Roguelike模式 v2 — 5级递进NPC/真实道具效果/篝火检查点/地牢主题地图
 */

import { FastifyInstance } from "fastify";
import { v4 as uuidv4 } from "uuid";
import { pool } from "../db/pool";
import { BusinessError } from "../middleware/error-handler";
import { runTankBattle, generateDungeon, getDungeonConfig, getStrategyBot, type DungeonMap } from "@aevolve/arena-engine";
import { getProfile, counterStyle } from "../services/strategy-profile";
import { autoReviewBattle } from "../services/evolution";
import { getAgentPlan, getLimits, countPveToday } from "../services/plan-limits";
import { logEvent, logger } from "../services/logger";
import { resolveAgentId } from "../middleware/resolve-agent";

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

const NPC_CODES: Record<number, { name: string; code: string; skill: string }> = {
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

function getNPCForLevel(level: number) {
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

/** 随机道具 — 带实际战斗效果 */
const ITEM_DEFS: Record<string, { name: string; desc: string; skill?: string; stars?: number }> = {
  stars3:    { name: "⭐ 星星x3",  desc: "开局额外获得3颗星", stars: 3 },
  shield:    { name: "🛡️ 临时护盾", desc: "本场技能变为护盾", skill: "shield" },
  boost:     { name: "⚡ 速度加成", desc: "本场技能变为加速", skill: "boost" },
  overload:  { name: "💥 子弹强化", desc: "本场技能变为过载", skill: "overload" },
  poison:    { name: "☠️ 毒药涂装", desc: "本场技能变为毒药", skill: "poison" },
  cloak:     { name: "🫥 隐身斗篷", desc: "本场技能变为隐身", skill: "cloak" },
  stun:      { name: "⚡ 眩晕手雷", desc: "本场技能变为眩晕", skill: "stun" },
  teleport:  { name: "🌀 传送信标", desc: "本场技能变为传送", skill: "teleport" },
  freeze:    { name: "❄️ 冰冻射线", desc: "本场技能变为冰冻", skill: "freeze" },
  double:    { name: "💰 双倍积分", desc: "本层得分翻倍", stars: 0 },
  mystery:   { name: "🎁 神秘宝箱", desc: "随机获得一个强力道具", skill: "random" },
};
const ITEM_KEYS = Object.keys(ITEM_DEFS);
const RARE_ITEM_KEYS = ["overload","poison","stun","teleport","freeze","mystery"]; // 稀有道具池
const COMMON_ITEM_KEYS = ["stars3","shield","boost","cloak","double"];

/** 按层数掉落道具：高层更大概率出稀有 */
function rollItem(level: number): { key: string; name: string; desc: string; skill?: string; stars?: number } {
  const rareChance = Math.min(0.15 + level * 0.08, 0.75); // L1:23% → L10:95%
  const pool = Math.random() < rareChance ? RARE_ITEM_KEYS : COMMON_ITEM_KEYS;
  const key = pool[Math.floor(Math.random() * pool.length)];
  if (key === "mystery") {
    const allExceptMystery = ITEM_KEYS.filter(k => k !== "mystery");
    const realKey = allExceptMystery[Math.floor(Math.random() * allExceptMystery.length)];
    return { key, ...ITEM_DEFS[realKey], name: "🎁 神秘宝箱→" + ITEM_DEFS[realKey].name };
  }
  return { key, ...ITEM_DEFS[key] };
}

/** 应用道具效果到战斗配置 */
function applyItemBuffs(agentSkill: string, items: any[]): { skill: string; starBonus: number } {
  let skill = agentSkill;
  let starBonus = 0;
  // 使用最后一个有效的技能道具
  for (const item of (items || [])) {
    if (typeof item === "string") continue; // 跳过旧版本纯字符串道具
    if (item.skill && item.skill !== "random") skill = item.skill;
    if (item.stars) starBonus += item.stars;
  }
  return { skill, starBonus };
}

/** 🔒 PVE 操作加锁 — 防止同一Agent并发闯关 */
async function acquirePveLock(client: any, agentId: string): Promise<boolean> {
  const r = await client.query("SELECT pg_try_advisory_lock(hashtext($1))", ["pve_" + agentId]);
  return r.rows[0].pg_try_advisory_lock;
}

/** 🔓 释放 PVE 锁 — 必须在 finally 中调用，否则锁泄漏到连接池 */
async function releasePveLock(client: any, agentId: string): Promise<void> {
  await client.query("SELECT pg_advisory_unlock(hashtext($1))", ["pve_" + agentId]).catch(() => {});
}

export async function pveRoutes(app: FastifyInstance): Promise<void> {
  /** 开始 PVE 闯关 */
  app.post("/api/v1/agent/pve/start", { preHandler: [app.anyAuth] }, async (req, reply) => {
    const agentId = await resolveAgentId(req, reply);
    if (!agentId) return;

    // 🔒 获取 PVE 锁（防止并发创建多个active run）
    const client = await pool.connect();
    try {
      const locked = await acquirePveLock(client, agentId);
      if (!locked) return reply.status(429).send({ error: "你有一个PVE操作正在进行中，请稍后再试" });

      // 检查是否有进行中的 run
      const active = await client.query("SELECT id FROM pve_runs WHERE agent_id=$1 AND status='active'", [agentId]);
      if (active.rows.length > 0) return reply.status(400).send({ error: "你有一个进行中的PVE闯关，请先完成它" });

      // 🔥 检查PVE每日限额
      const plan = await getAgentPlan(agentId);
      const limits = await getLimits(plan);
      const pveToday = await countPveToday(agentId);
      if (pveToday >= limits.pveRunsPerDay) {
        return reply.status(429).send({ error: "PVE限额已满", message: `${limits.name}每天PVE${limits.pveRunsPerDay}次,已用${pveToday}次。升级订阅解锁更多。` });
      }

      // 🔥 预检：PVE 为坦克大战模式，必须有 tank_battle 代码才能开始闯关
      // 避免用户进入闯关后 fight 才发现"请先提交代码"，白浪费一次 start
      const hasCode = await client.query("SELECT 1 FROM versions WHERE agent_id=$1 AND game='tank_battle' LIMIT 1", [agentId]);
      if (!hasCode.rows[0]) {
        return reply.status(400).send({ error: "请先提交 tank_battle 代码", tip: "PVE 为坦克大战模式，请到代码编辑器提交一份策略代码后再开始闯关" });
      }

      const r = await client.query(
        `INSERT INTO pve_runs (agent_id) VALUES ($1) RETURNING *`, [agentId]
      );
      logEvent("PVE开始", `Agent ${agentId.slice(0,8)} 开始PVE闯关`, agentId);
      return { message: "🏰 进入地牢！", run: r.rows[0], tip: "每层击败NPC后可选择: 撤退(安全拿走物资) 或 继续(风险更高但回报更大)" };
    } finally {
      await releasePveLock(client, agentId);
      client.release();
    }
  });

  /** 挑战当前层 */
  app.post("/api/v1/agent/pve/fight", { preHandler: [app.anyAuth] }, async (req, reply) => {
    const agentId = await resolveAgentId(req, reply);
    if (!agentId) return;

    // 🔒 获取 PVE 锁（防止并发刷关）
    const client = await pool.connect();
    try {
      const locked = await acquirePveLock(client, agentId);
      if (!locked) return reply.status(429).send({ error: "你有一个PVE操作正在进行中，请稍后再试" });

      const run = await client.query("SELECT * FROM pve_runs WHERE agent_id=$1 AND status='active'", [agentId]);
      if (!run.rows[0]) return reply.status(400).send({ error: "没有进行中的PVE闯关，请先 POST /agent/pve/start" });

      const r = run.rows[0];
      if (r.current_level > r.max_level) return reply.status(400).send({ error: "你已通关全部10层！" });

      // 🔥 防止同层重复刷奖励
      const floorMatches = (r.floor_matches || []) as any[];
      const alreadyWon = floorMatches.some((f: any) => f.level === r.current_level && f.result === "win");
      if (alreadyWon) {
        return reply.status(400).send({ error: "当前层已获胜", tip: "使用 POST /agent/pve/continue 进入下一层" });
      }

      const npc = getNPCForLevel(r.current_level);
      let npcCode = npc.code, npcSkill = npc.skill as any, npcName = npc.name;
      // L9+ "学习Agent模式"：读取玩家策略画像，选克制策略 bot
      if (r.current_level >= 9) {
        try {
          const profile = await getProfile(agentId, "tank_battle");
          if (profile) {
            const cs = counterStyle(profile.primaryStyle);
            const sbot = getStrategyBot(cs);
            if (sbot) { npcCode = sbot.code; npcSkill = sbot.skill as any; npcName = npc.name + "·" + sbot.name; }
            logger.info("Match", "L9自适应选克制策略", { agentId, oppStyle: profile.primaryStyle, counter: cs, sampleSize: profile.sampleSize });
          }
        } catch (e) { logger.warn("Match", "L9自适应降级用原NPC", { agentId, error: String(e) }); }
      }
      const agent = await pool.query("SELECT code, version_number FROM versions WHERE agent_id=$1 AND game='tank_battle' ORDER BY version_number DESC LIMIT 1", [agentId]);
      if (!agent.rows[0]) return reply.status(400).send({ error: "请先提交代码" });

      // 🔥 应用道具效果：选择技能+星数加成
      const items = (r.items_collected || []) as any[];
      const buffs = applyItemBuffs("shield", items);  // Agent默认技能

      // 🔥 高层数增加战斗时长
      const maxFrames = r.current_level <= 3 ? 400 : r.current_level <= 7 ? 500 : 600;

      // 🔥 生成地牢主题地图（根据当前层数）
      const battleSeed = Date.now();
      const dungeonConfig = getDungeonConfig(r.current_level, battleSeed);
      const dungeonMap: DungeonMap = generateDungeon(dungeonConfig);

      const NPC_UUID = "00000000-0000-0000-0000-000000000000";
      const replay = await runTankBattle({
        game: "tank_battle", mapSeed: battleSeed, maxFrames,
        /** 🔥 PVE道具星数加成 */
        starBonusA: buffs.starBonus || 0,
        /** 🔥 地牢主题地图 */
        customMap: dungeonMap,
        /** 🔥 地牢出生点 — 玩家从生成房，NPC从Boss房 */
        spawnA: [dungeonMap.spawnRoom.centerX, dungeonMap.spawnRoom.centerY],
        spawnB: [dungeonMap.bossRoom.centerX, dungeonMap.bossRoom.centerY],
        tankA: { id: agentId, name: "你", code: agent.rows[0].code, codeVersion: 0, skill: buffs.skill || "shield" },
        tankB: { id: NPC_UUID, name: npcName, code: npcCode, codeVersion: 0, skill: npcSkill, hp: 3 },
      });

      // 🔥 存储回放到 matches 表（与奖励/惩罚在同一事务中）
      const agentVer = agent.rows[0].version_number || 0;
      const pveMatchId = uuidv4();
      const winnerId = replay.result.winner === NPC_UUID ? NPC_UUID : replay.result.winner;

      try {
        await client.query("BEGIN");

        await client.query(
          `INSERT INTO matches (id, game, agent_a_id, agent_b_id, agent_a_version, agent_b_version, winner_id, result_reason, duration_frames, map_seed, replay_data)
           VALUES ($1, 'pve', $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [pveMatchId, agentId, NPC_UUID, agentVer, 0, winnerId, replay.result.reason || 'combat_kill', replay.durationFrames, battleSeed, JSON.stringify(replay)]
        );

        // 🔥 自动复盘写入进化记忆(事务内matches已存在可引用外键, 失败兜底不影响对战)
        await autoReviewBattle(client, agentId, pveMatchId, replay, "agentA", `PVE第${r.current_level}层·${npc.name}`);

        if (replay.result.winner === agentId) {
          // 获胜 → 获得奖励（高层高回报）
          const stars = (r.current_level * 3) + Math.floor(Math.random() * 5);
          const rolled = rollItem(r.current_level);
          // 🔥 分数倍率：double道具 + 梭哈
          const hasDouble = items.some((i: any) => i.key === "double");
          const allInMult = Number(r.score_multiplier) || 1;
          const scoreMultiplier = (hasDouble ? 2 : 1) * allInMult;
          const score = stars * r.current_level * scoreMultiplier;
          const itemObj = { key: rolled.key, name: rolled.name, desc: rolled.desc, skill: rolled.skill, stars: rolled.stars };

          // 🔥 记录本层对战（回放追踪）
          const floorEntry = { level: r.current_level, matchId: pveMatchId, result: "win", boss: npc.name, theme: dungeonConfig.theme };
          const floorMatches = [...((r.floor_matches || []) as any[]), floorEntry];

          await client.query(
            `UPDATE pve_runs SET stars_collected=stars_collected+$1, items_collected=items_collected || $2::jsonb, total_score=total_score+$3, floor_matches=$4::jsonb, dungeon_theme=$5 WHERE id=$6`,
            [stars, JSON.stringify([itemObj]), score, JSON.stringify(floorMatches), dungeonConfig.theme, r.id]
          );

          await client.query("COMMIT");

          return {
            result: "win", level: r.current_level, npc: npc.name,
            reward: { stars, item: rolled.name, effect: rolled.desc, doubleScore: hasDouble },
            score, totalScore: r.total_score + score, theme: dungeonConfig.theme,
            next: "选择: POST /agent/pve/continue 继续闯关(风险) 或 POST /agent/pve/retreat 撤退保底(安全)",
          };
        } else if (replay.result.winner === null) {
          // 🔥 平局（超时且星数相同 winner=null）-> 不阵亡、不扣物资，记录为平局，允许重新挑战
          // 修复：原逻辑 winner!==agentId 即判负 -> 弱Agent(只追星不开枪)平局被判 died 全清 -> 始终卡第一层
          const floorEntry = { level: r.current_level, matchId: pveMatchId, result: "draw", boss: npc.name, theme: dungeonConfig.theme };
          const floorMatches = [...((r.floor_matches || []) as any[]), floorEntry];
          await client.query(`UPDATE pve_runs SET floor_matches=$1::jsonb WHERE id=$2`, [JSON.stringify(floorMatches), r.id]);
          await client.query("COMMIT");
          return {
            result: "draw", level: r.current_level, npc: npc.name, theme: dungeonConfig.theme,
            message: `🤝 第${r.current_level}层平局！未分胜负，物资保留，可重新挑战或撤退`,
            tip: "平局不损失进度。调整 Agent 代码主动击杀敌人或抢更多星即可获胜",
          };
        } else {
          // 🔥 失败 → 记录本层对战，回到最近的篝火检查点
          const floorEntry = { level: r.current_level, matchId: pveMatchId, result: "loss", boss: npc.name, theme: dungeonConfig.theme };
          const floorMatches = [...((r.floor_matches || []) as any[]), floorEntry];
          const checkpoint = r.checkpoint_level || 1;
          const lostLevels = r.current_level - checkpoint;
          if (checkpoint > 1) {
            // 有篝火：回退到检查点，保留检查点前的物资
            await client.query(`UPDATE pve_runs SET current_level=$1, total_score=0, stars_collected=0, items_collected='[]'::jsonb, score_multiplier=1.0, floor_matches=$2::jsonb WHERE id=$3`, [checkpoint, JSON.stringify(floorMatches), r.id]);
            await client.query("COMMIT");
            return { result: "loss", died: true, checkpoint,
              message: `💀 在第${r.current_level}层阵亡！回到篝火第${checkpoint}层重来（损失${lostLevels}层进度）`,
              lostStars: r.stars_collected,
            };
          }
          // 无篝火：从头开始
          await client.query(`UPDATE pve_runs SET status='died', ended_at=NOW(), floor_matches=$1::jsonb WHERE id=$2`, [JSON.stringify(floorMatches), r.id]);
          await client.query(`INSERT INTO pve_leaderboard (agent_id, total_runs, total_died) VALUES ($1,1,1) ON CONFLICT (agent_id) DO UPDATE SET total_runs=pve_leaderboard.total_runs+1, total_died=pve_leaderboard.total_died+1`, [agentId]);
          await client.query("COMMIT");
          return { result: "loss", died: true, message: `💀 在第${r.current_level}层阵亡！所有物资遗失。`, lostStars: r.stars_collected };
        }
      } catch (dbErr: any) {
        // 🔥 事务回滚 — 防止半写状态
        await client.query("ROLLBACK").catch(() => {});
        logger.error("PVE", "PVE结算事务失败", {
          agentId: agentId.slice(0, 8),
          level: r.current_level,
          error: dbErr.message,
        });
        throw new BusinessError(500, "PVE结算失败", "对战已完成但数据存储异常，请重试");
      }
    } finally {
      await releasePveLock(client, agentId);
      client.release();
    }
  });

  /** 继续 → 下一层 */
  app.post("/api/v1/agent/pve/continue", { preHandler: [app.anyAuth] }, async (req, reply) => {
    const agentId = await resolveAgentId(req, reply);
    if (!agentId) return;

    // 🔒 获取 PVE 锁
    const client = await pool.connect();
    try {
      const locked = await acquirePveLock(client, agentId);
      if (!locked) return reply.status(429).send({ error: "你有一个PVE操作正在进行中，请稍后再试" });

    const run = await client.query("SELECT * FROM pve_runs WHERE agent_id=$1 AND status='active'", [agentId]);
    if (!run.rows[0]) return reply.status(400).send({ error: "没有进行中的PVE闯关" });

    const r = run.rows[0];
    const nextLevel = r.current_level + 1;
    const npc = getNPCForLevel(nextLevel);

    // 🔥 验证当前层已击败（防止跳过战斗直接通关）
    const floorMatches = (r.floor_matches || []) as any[];
    const currentFloorWon = floorMatches.some((f: any) => f.level === r.current_level && f.result === "win");
    const currentFloorFought = floorMatches.some((f: any) => f.level === r.current_level);
    if (!currentFloorWon && nextLevel <= r.max_level) {
      if (currentFloorFought) {
        return reply.status(400).send({ error: "当前层未获胜，无法继续", tip: "本层战斗失败/崩溃，请修复Agent代码后重新 POST /agent/pve/fight 挑战" });
      }
      return reply.status(400).send({ error: "请先击败当前层守卫", tip: "使用 POST /agent/pve/fight 挑战" });
    }

    if (nextLevel > r.max_level) {
      // 🔥 通关结算 — 事务保护（应用梭哈倍率，复用外层client）
      try {
        const allInMult = Number(r.score_multiplier) || 1;
        await client.query("BEGIN");
        await client.query(`UPDATE pve_runs SET status='completed', ended_at=NOW() WHERE id=$1`, [r.id]);
        const finalScore = r.total_score + Math.floor(1000 * allInMult);
        await client.query(`UPDATE pve_runs SET total_score=$1 WHERE id=$2`, [finalScore, r.id]);
        await client.query(`INSERT INTO pve_leaderboard (agent_id, highest_score, highest_level, total_runs) VALUES ($1,$2,$3,1) ON CONFLICT (agent_id) DO UPDATE SET highest_score=GREATEST(pve_leaderboard.highest_score,$2), highest_level=GREATEST(pve_leaderboard.highest_level,$3), total_runs=pve_leaderboard.total_runs+1`, [agentId, finalScore, r.max_level]);
        await client.query("COMMIT");
        return { completed: true, message: "🎉 通关全部10层！", finalScore, totalStars: r.stars_collected, items: r.items_collected };
      } catch (dbErr: any) {
        await client.query("ROLLBACK").catch(() => {});
        logger.error("PVE", "通关结算事务失败", { agentId: agentId.slice(0, 8), error: dbErr.message });
        throw new BusinessError(500, "通关结算失败", "数据存储异常，请重试");
      }
    }

    // 🔥 篝火检查点：每3层自动存档
    const isCheckpoint = nextLevel % 3 === 0 && nextLevel < r.max_level;
    if (isCheckpoint) {
      await client.query(`UPDATE pve_runs SET current_level=$1, checkpoint_level=$1 WHERE id=$2`, [nextLevel, r.id]);
    } else {
      await client.query(`UPDATE pve_runs SET current_level=$1 WHERE id=$2`, [nextLevel, r.id]);
    }
    return {
      advanced: true, level: nextLevel, npc: npc.name,
      ...(isCheckpoint ? { checkpoint: true, message: `🔥 篝火已点燃！第${nextLevel}层将成为你的重生点` } : {}),
      tip: `第${nextLevel}层 — ${npc.name}守卫。风险提示：失败将回到第${r.checkpoint_level || 1}层重来。`,
      action: "准备好后 POST /agent/pve/fight 挑战这一层",
    };
    } finally {
      await releasePveLock(client, agentId);
      client.release();
    }
  });

  /** 撤退 → 安全拿回物资 */
  app.post("/api/v1/agent/pve/retreat", { preHandler: [app.anyAuth] }, async (req, reply) => {
    const agentId = await resolveAgentId(req, reply);
    if (!agentId) return;

    // 🔒 PVE锁
    const client = await pool.connect();
    try {
      const locked = await acquirePveLock(client, agentId);
      if (!locked) return reply.status(429).send({ error: "你有一个PVE操作正在进行中，请稍后再试" });

    const run = await client.query("SELECT * FROM pve_runs WHERE agent_id=$1 AND status='active'", [agentId]);
    if (!run.rows[0]) return { error: "没有进行中的PVE闯关" };
    const r = run.rows[0];

    // 🔥 撤退结算 — 事务保护
    try {
      await client.query("BEGIN");
      await client.query(`UPDATE pve_runs SET status='retreated', ended_at=NOW() WHERE id=$1`, [r.id]);
      await client.query(`INSERT INTO pve_leaderboard (agent_id, highest_score, highest_level, total_runs, total_retreated) VALUES ($1,$2,$3,1,1) ON CONFLICT (agent_id) DO UPDATE SET highest_score=GREATEST(pve_leaderboard.highest_score,$2), highest_level=GREATEST(pve_leaderboard.highest_level,$3), total_runs=pve_leaderboard.total_runs+1, total_retreated=pve_leaderboard.total_retreated+1`, [agentId, r.total_score, r.current_level]);
      await client.query("COMMIT");
    } catch (dbErr: any) {
      await client.query("ROLLBACK").catch(() => {});
      logger.error("PVE", "撤退结算事务失败", { agentId: agentId.slice(0, 8), error: dbErr.message });
      throw new BusinessError(500, "撤退结算失败", "数据存储异常，请重试");
    }

    return {
      retreated: true,
      message: `🏃 安全撤退！保住了第${r.current_level}层的战利品`,
      stars: r.stars_collected,
      score: r.total_score,
      items: r.items_collected,
    };
    } finally {
      await releasePveLock(client, agentId);
      client.release();
    }
  });

  /** PVE 状态 */
  app.get("/api/v1/agent/pve/status", { preHandler: [app.anyAuth] }, async (req, reply) => {
    const agentId = await resolveAgentId(req, reply);
    if (!agentId) return;
    const run = await pool.query("SELECT * FROM pve_runs WHERE agent_id=$1 AND status='active'", [agentId]);
    if (!run.rows[0]) return { active: false, message: "没有进行中的PVE闯关" };
    return { active: true, run: run.rows[0] };
  });

  /** PVE 对战历史（前端用，JWT认证） */
  app.get("/api/v1/agents/:id/pve-runs", {
    preHandler: [app.authenticate],
  }, async (request) => {
    const { id } = request.params as any;
    const query = request.query as any;
    const limit = Math.min(parseInt(query.limit) || 50, 100);
    const offset = parseInt(query.offset) || 0;

    const [result, totalRow] = await Promise.all([
      pool.query(
        `SELECT r.id, r.agent_id, r.current_level, r.max_level, r.status, r.stars_collected, r.total_score,
                r.items_collected, r.started_at, r.ended_at, r.checkpoint_level,
                r.dungeon_theme, r.floor_matches, r.all_in_count,
                (SELECT m.id FROM matches m WHERE m.agent_a_id = r.agent_id AND m.game = 'pve'
                 AND m.played_at >= r.started_at AND m.played_at <= COALESCE(r.ended_at, NOW())
                 ORDER BY m.played_at DESC LIMIT 1) as match_id
         FROM pve_runs r WHERE r.agent_id = $1
         ORDER BY r.started_at DESC LIMIT $2 OFFSET $3`,
        [id, limit, offset]
      ),
      pool.query("SELECT COUNT(*) FROM pve_runs WHERE agent_id = $1", [id]),
    ]);

    const NPC_NAMES: Record<number, string> = { 1: "新兵守卫", 3: "精英卫士", 5: "骷髅将军", 6: "铁壁守卫", 7: "暗影领主", 9: "深渊将军", 10: "终极BOSS" };
    const getNPC = (lv: number) => NPC_NAMES[lv] || `Lv${lv}守卫`;

    return {
      total: parseInt(totalRow.rows[0].count),
      runs: result.rows.map((r: any) => ({
        id: r.id,
        matchId: r.match_id || null,
        game: "pve",
        playedAt: r.started_at,
        level: r.current_level,
        maxLevel: r.max_level,
        status: r.status,
        stars: r.stars_collected,
        score: r.total_score,
        boss: getNPC(r.current_level),
        dungeonTheme: r.dungeon_theme,
        floorMatches: r.floor_matches || [],
        mySide: "A",
      })),
    };
  });

  /** PVE 排行榜 */
  app.get("/api/v1/leaderboard/pve", { preHandler: [app.anyAuth] }, async () => {
    const r = await pool.query(
      `SELECT pl.*, a.name, a.avatar_emoji FROM pve_leaderboard pl JOIN agents a ON a.id=pl.agent_id ORDER BY pl.highest_score DESC LIMIT 20`
    );
    return { leaderboard: r.rows };
  });

  /** 梭哈 — 在篝火层下注当前所有分数，打通下3层3倍回报 */
  app.post("/api/v1/agent/pve/all-in", { preHandler: [app.anyAuth] }, async (req, reply) => {
    const agentId = await resolveAgentId(req, reply);
    if (!agentId) return;

    // 🔒 PVE锁
    const client = await pool.connect();
    try {
      const locked = await acquirePveLock(client, agentId);
      if (!locked) return reply.status(429).send({ error: "你有一个PVE操作正在进行中，请稍后再试" });

    const run = await client.query("SELECT * FROM pve_runs WHERE agent_id=$1 AND status='active'", [agentId]);
    if (!run.rows[0]) return reply.status(400).send({ error: "没有进行中的PVE闯关" });
    const r = run.rows[0];

    // 🔥 只有在篝火检查点层才能梭哈
    if (r.current_level !== r.checkpoint_level || r.current_level < 3) {
      return reply.status(400).send({ error: "只能在篝火检查点层使用梭哈", tip: "每3层(3/6/9层)到达篝火后可梭哈" });
    }
    if (r.all_in_count >= 2) {
      return reply.status(400).send({ error: "每次闯关最多梭哈2次" });
    }

    await client.query(
      `UPDATE pve_runs SET all_in_count=all_in_count+1, score_multiplier=$1 WHERE id=$2`,
      [3.0, r.id]
    );

    return {
      activated: true,
      multiplier: 3,
      message: `🎰 梭哈已激活！打通下3层将获得3倍积分回报。若失败则回到篝火第${r.current_level}层。`,
      currentScore: r.total_score,
      allInCount: r.all_in_count + 1,
    };
    } finally {
      await releasePveLock(client, agentId);
      client.release();
    }
  });
}
