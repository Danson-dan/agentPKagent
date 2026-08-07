/**
 * @Author: Danson zheng
 * @Date: 2026-08-06
 * @Description: 参数化坦克 bot 模板 - 6维权重(追星/开火距离/躲弹距离/技能距离/撤退血量/攻击性)注入，
 *               供 P4 ES 自进化循环评估调参。buildParametricBot(weights) 主入口。
 *               所有非 BFS 移动经 safeGo() 检查前方地形，避免踩陷阱/水死亡。
 */

export interface BotWeights {
  starW: number;       // 追星权重 0-1
  fireDist: number;    // 开火判定距离 1-6
  dodgeDist: number;   // 躲弹触发距离 1-4
  skillDist: number;   // 技能释放距离 2-6
  retreatHp: number;   // 撤退血量阈值 1-3
  aggression: number;  // 主动追敌倾向 0-1
}

const TEMPLATE = `function onIdle(me,enemy,game){
  var mx=me.tank.position[0],my=me.tank.position[1];
  var W=game.map.length,H=game.map[0].length;
  var STARW=__STARW__,FIRED=__FIRED__,DODGED=__DODGED__,SKILLD=__SKILLD__,RETHP=__RETHP__,AGGR=__AGGR__;
  function bfs(tx,ty){var q=[[mx,my,null,null]],h=0,v={};v[mx+","+my]=1;while(h<q.length&&h<W*H*2){var c=q[h++],cx=c[0],cy=c[1];if(cx===tx&&cy===ty)return c[2]!=null?[c[2],c[3]]:null;var n=[[cx+1,cy],[cx-1,cy],[cx,cy+1],[cx,cy-1]];for(var i=0;i<4;i++){var nx=n[i][0],ny=n[i][1],k=nx+","+ny;if(nx>=0&&nx<W&&ny>=0&&ny<H&&!v[k]&&game.map[nx][ny]!=="x"&&game.map[nx][ny]!=="~"&&game.map[nx][ny]!=="t"){v[k]=1;var fs=c[2]!=null?[c[2],c[3]]:[nx,ny];q.push([nx,ny,fs[0],fs[1]]);}}}return null;}
  function mv(next){if(!next)return;if(next[0]>mx&&me.tank.direction!=="right")me.turn("right");else if(next[0]<mx&&me.tank.direction!=="left")me.turn("left");else if(next[1]>my&&me.tank.direction!=="down")me.turn("down");else if(next[1]<my&&me.tank.direction!=="up")me.turn("up");else me.go();}
  function safeGo(){var dirs=[["right",1,0],["left",-1,0],["down",0,1],["up",0,-1]];for(var i=0;i<4;i++){if(dirs[i][0]===me.tank.direction){var fx=mx+dirs[i][1],fy=my+dirs[i][2];if(fx>=0&&fx<W&&fy>=0&&fy<H&&game.map[fx][fy]!=="x"&&game.map[fx][fy]!=="~"&&game.map[fx][fy]!=="t"){me.go();return;}break;}}for(var j=0;j<4;j++){var d=dirs[j],fx2=mx+d[1],fy2=my+d[2];if(fx2>=0&&fx2<W&&fy2>=0&&fy2<H&&game.map[fx2][fy2]!=="x"&&game.map[fx2][fy2]!=="~"&&game.map[fx2][fy2]!=="t"){me.turn(d[0]);return;}}}
  if(enemy.bullet){var bx=enemy.bullet.position[0],by=enemy.bullet.position[1];if(Math.abs(bx-mx)+Math.abs(by-my)<=DODGED){safeGo();return;}}
  if(me.skill&&me.skill.remainingCooldownFrames===0&&enemy.tank){var sd=Math.abs(enemy.tank.position[0]-mx)+Math.abs(enemy.tank.position[1]-my);if(sd<=SKILLD){me.shield();return;}}
  if(me.tank.hp<=RETHP&&enemy.tank){safeGo();return;}
  if(game.star&&Math.random()<STARW){var ns=bfs(game.star[0],game.star[1]);if(ns){mv(ns);return;}}
  if(enemy.tank){var ex=enemy.tank.position[0],ey=enemy.tank.position[1],dx=ex-mx,dy=ey-my;var sx=Math.abs(dy)<=1&&((dx>0&&me.tank.direction==="right")||(dx<0&&me.tank.direction==="left"));var sy=Math.abs(dx)<=1&&((dy>0&&me.tank.direction==="down")||(dy<0&&me.tank.direction==="up"));if(sx||sy){me.fire();return;}if(Math.abs(dx)+Math.abs(dy)<=FIRED){if(Math.abs(dx)>Math.abs(dy)){if(dx>0&&me.tank.direction!=="right")me.turn("right");else if(dx<0&&me.tank.direction!=="left")me.turn("left");}else{if(dy>0&&me.tank.direction!=="down")me.turn("down");else if(dy<0&&me.tank.direction!=="up")me.turn("up");}me.fire();return;}if(Math.random()<AGGR){var ne=bfs(ex,ey);if(ne){mv(ne);return;}}}
  if(game.star){var ns2=bfs(game.star[0],game.star[1]);if(ns2){mv(ns2);return;}}
  safeGo();
}`;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function buildParametricBot(w: BotWeights): { code: string; skill: string } {
  const code = TEMPLATE
    .replace(/__STARW__/g, String(clamp(w.starW, 0, 1)))
    .replace(/__FIRED__/g, String(Math.round(clamp(w.fireDist, 1, 6))))
    .replace(/__DODGED__/g, String(Math.round(clamp(w.dodgeDist, 1, 4))))
    .replace(/__SKILLD__/g, String(Math.round(clamp(w.skillDist, 2, 6))))
    .replace(/__RETHP__/g, String(Math.round(clamp(w.retreatHp, 1, 3))))
    .replace(/__AGGR__/g, String(clamp(w.aggression, 0, 1)));
  return { code, skill: "shield" };
}

export function randomWeights(): BotWeights {
  return {
    starW: Math.random(),
    fireDist: 1 + Math.floor(Math.random() * 6),
    dodgeDist: 1 + Math.floor(Math.random() * 4),
    skillDist: 2 + Math.floor(Math.random() * 5),
    retreatHp: 1 + Math.floor(Math.random() * 3),
    aggression: Math.random(),
  };
}

export function mutateWeights(w: BotWeights, rate: number = 0.2): BotWeights {
  const g = () => (Math.random() + Math.random() - 1) * rate;
  return {
    starW: clamp(w.starW + g(), 0, 1),
    fireDist: clamp(w.fireDist + g() * 3, 1, 6),
    dodgeDist: clamp(w.dodgeDist + g() * 2, 1, 4),
    skillDist: clamp(w.skillDist + g() * 2, 2, 6),
    retreatHp: clamp(w.retreatHp + g() * 2, 1, 3),
    aggression: clamp(w.aggression + g(), 0, 1),
  };
}
