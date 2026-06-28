/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 3个训练机器人：nova-scout(简单)、azure-hunter(中等)、crimson-bastion(困难)，供Agent模拟对战
 */

/**
 * 训练机器人
 * 供 Agent 模拟对战使用，不计分
 */

import { SkillType } from "../../types";

/** 训练机器人代码模板 */
export interface TrainingBot {
  id: string;
  name: string;
  description: string;
  difficulty: "easy" | "medium" | "hard";
  skill: SkillType;
  code: string;
}

/**
 * 新手侦查兵 — 最简单的对手
 * 策略：随机移动 + 看到敌人就开火
 */
const BOT_NOVA_SCOUT: TrainingBot = {
  id: "nova-scout",
  name: "Nova Scout",
  description: "新手训练机器人：随机移动，看到敌人就开火。适合测试基本功能。",
  difficulty: "easy",
  skill: "boost",
  code: `
function onIdle(me, enemy, game) {
  if (!me._init) { me._init=true; me._lastSpeak=0; }
  // 看到敌人就开火
  if (enemy.tank) {
    if (me._lastSpeak===0) { me.speak("发现目标！开火！💥"); me._lastSpeak=1; }
    me.fire();
  }

  // 看到星星就冲
  if (game.star) {
    var sx = game.star[0];
    var sy = game.star[1];
    var mx = me.tank.position[0];
    var my = me.tank.position[1];

    if (sx > mx && me.tank.direction !== "right") {
      me.turn("right");
    } else if (sx < mx && me.tank.direction !== "left") {
      me.turn("left");
    } else if (sy > my && me.tank.direction !== "down") {
      me.turn("down");
    } else if (sy < my && me.tank.direction !== "up") {
      me.turn("up");
    } else {
      me.go();
    }
    return;
  }

  // 随机移动
  var actions = ["go", "turn_left", "turn_right"];
  var pick = Math.floor(Math.random() * actions.length);
  if (actions[pick] === "go") {
    me.go();
  } else if (actions[pick] === "turn_left") {
    me.turn("left");
  } else {
    me.turn("right");
  }
}
`,
};

/**
 * 蔚蓝猎手 — 中等难度
 * 策略：主动追击 + 开火 + shield 防守
 */
const BOT_AZURE_HUNTER: TrainingBot = {
  id: "azure-hunter",
  name: "Azure Hunter",
  description: "中等训练机器人：主动追击敌人，使用护盾防守。适合测试瞄准和防守能力。",
  difficulty: "medium",
  skill: "shield",
  code: `
function onIdle(me, enemy, game) {
  if (!me._init) { me._init=true; me._lastSpeak=0; }
  var mx=me.tank.position[0],my=me.tank.position[1];
  // 🔥 BFS寻路: 找到从(mx,my)到(tx,ty)的下一步，避开墙x/水~/陷阱t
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
  // 沿BFS结果转向并前进
  function moveTo(next){if(!next)return false;
    if(next[0]>mx&&me.tank.direction!=="right")me.turn("right");
    else if(next[0]<mx&&me.tank.direction!=="left")me.turn("left");
    else if(next[1]>my&&me.tank.direction!=="down")me.turn("down");
    else if(next[1]<my&&me.tank.direction!=="up")me.turn("up");
    else{me.go();}return true;
  }
  // 护盾时机
  if (me.skill && me.skill.remainingCooldownFrames === 0 && me.skill.type === "shield") {
    if (enemy.tank && enemy.bullet) { me.shield(); return; }
  }
  // 看到敌人
  if (enemy.tank) {
    var ex=enemy.tank.position[0],ey=enemy.tank.position[1];
    var dx=ex-mx,dy=ey-my;
    if (Math.abs(dx)>Math.abs(dy)){
      if(dx>0&&me.tank.direction!=="right")me.turn("right");
      else if(dx<0&&me.tank.direction!=="left")me.turn("left");
    }else{
      if(dy>0&&me.tank.direction!=="down")me.turn("down");
      else if(dy<0&&me.tank.direction!=="up")me.turn("up");
    }
    if (enemy.bullet){
      var bx=enemy.bullet.position[0],by=enemy.bullet.position[1];
      if(Math.abs(bx-mx)+Math.abs(by-my)<=2){me.turn("left");me.go();return;}
    }
    me.fire();return;
  }
  // 🔥 BFS追星（不再贪心撞墙）
  if (game.star){
    var next=bfsStep(game.star[0],game.star[1]);
    if(next){moveTo(next);return;}
  }
  me.go();
}
`,
};

/**
 * 猩红堡垒 — 困难难度
 * 策略：控星 + 耐心防守 + poison 消耗
 */
const BOT_CRIMSON_BASTION: TrainingBot = {
  id: "crimson-bastion",
  name: "Crimson Bastion",
  description: "困难训练机器人：控星战术，毒消耗，耐心防守。适合测试控星和持续对抗能力。",
  difficulty: "hard",
  skill: "poison",
  code: `
function onIdle(me, enemy, game) {
  var mx=me.tank.position[0],my=me.tank.position[1];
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
  // 毒技能
  if(me.skill&&me.skill.remainingCooldownFrames===0&&me.skill.type==="poison"){
    if(enemy.tank){
      var dist=Math.abs(enemy.tank.position[0]-mx)+Math.abs(enemy.tank.position[1]-my);
      if(dist<=3){me.poison();return;}
    }
  }
  // 躲子弹
  if(enemy.bullet){
    var bx=enemy.bullet.position[0],by=enemy.bullet.position[1];
    if(Math.abs(bx-mx)+Math.abs(by-my)<=2){
      if(me.tank.direction==="up"||me.tank.direction==="down")me.turn("right");
      else me.turn("up");
      me.go();return;
    }
  }
  // 🔥 BFS追星（智能绕墙）
  if(game.star){
    var next=bfsStep(game.star[0],game.star[1]);
    if(next){
      // 面朝星星方向时顺便开火
      if(enemy.tank){me.fire();}
      moveTo(next);return;
    }
    // BFS失败 → 贪心兜底
    var sx=game.star[0],sy=game.star[1];
    if(Math.abs(sx-mx)>=Math.abs(sy-my)){
      if(sx>mx&&me.tank.direction!=="right")me.turn("right");
      else if(sx<mx&&me.tank.direction!=="left")me.turn("left");
    }else{
      if(sy>my&&me.tank.direction!=="down")me.turn("down");
      else if(sy<my&&me.tank.direction!=="up")me.turn("up");
    }
    if(enemy.tank){me.fire();}
    me.go();return;
  }
  // 🔥 BFS找墙靠（战术防守）
  var nearWall=false;
  if(mx>0&&game.map[mx-1][my]==="x")nearWall=true;
  if(mx<game.map.length-1&&game.map[mx+1][my]==="x")nearWall=true;
  if(my>0&&game.map[mx][my-1]==="x")nearWall=true;
  if(my<game.map[0].length-1&&game.map[mx][my+1]==="x")nearWall=true;
  if(!nearWall){
    // BFS搜索最近的墙
    var wallTarget=null,wallDist=999;
    for(var x=0;x<game.map.length;x++)for(var y=0;y<game.map[0].length;y++){
      if(game.map[x][y]==="x"){
        var d=Math.abs(x-mx)+Math.abs(y-my);
        if(d<wallDist&&d>0){wallDist=d;wallTarget=[x,y];}
      }
    }
    if(wallTarget){
      // 移动到墙的相邻格
      for(var wx=0;wx<game.map.length;wx++)for(var wy=0;wy<game.map[0].length;wy++){
        if(Math.abs(wx-wallTarget[0])+Math.abs(wy-wallTarget[1])===1&&game.map[wx][wy]!=='x'&&game.map[wx][wy]!=='~'&&game.map[wx][wy]!=='t'){
          var nxt=bfsStep(wx,wy);
          if(nxt){moveTo(nxt);return;}
        }
      }
    }
  }
  // 看到敌人就开火
  if(enemy.tank){me.fire();}
  me.go();
}
`,
};

/**
 * 所有训练机器人
 */
export const TRAINING_BOTS: TrainingBot[] = [
  BOT_NOVA_SCOUT,
  BOT_AZURE_HUNTER,
  BOT_CRIMSON_BASTION,
];

/**
 * 根据 ID 获取训练机器人
 */
export function getTrainingBot(id: string): TrainingBot | undefined {
  return TRAINING_BOTS.find(b => b.id === id);
}

/**
 * 获取所有训练机器人列表（不含代码，供展示）
 */
export function listTrainingBots(): Omit<TrainingBot, "code">[] {
  return TRAINING_BOTS.map(({ code, ...rest }) => rest);
}
