/**
 * @Author: Danson zheng
 * @Date: 2026-08-06
 * @Description: 坦克策略池 - 4个克制策略 bot(伏击/压制/掠夺/龟缩)，供 P3 战前自适应选用。
 *               每个 bot code 自包含(BFS 内联)，沙盒可执行。对应 strategy-profile.counterStyle。
 */

export interface StrategyBot {
  style: "ambush" | "suppress" | "raid" | "turtleneck";
  name: string;
  skill: string;
  code: string;
}

const BFS_BLOCK = `function bfs(tx,ty){var W=game.map.length,H=game.map[0].length,q=[[mx,my,null,null]],h=0,v={};v[mx+","+my]=1;while(h<q.length&&h<W*H*2){var c=q[h++],cx=c[0],cy=c[1];if(cx===tx&&cy===ty)return c[2]!=null?[c[2],c[3]]:null;var n=[[cx+1,cy],[cx-1,cy],[cx,cy+1],[cx,cy-1]];for(var i=0;i<4;i++){var nx=n[i][0],ny=n[i][1],k=nx+","+ny;if(nx>=0&&nx<W&&ny>=0&&ny<H&&!v[k]&&game.map[nx][ny]!=="x"&&game.map[nx][ny]!=="~"&&game.map[nx][ny]!=="t"){v[k]=1;var fs=c[2]!=null?[c[2],c[3]]:[nx,ny];q.push([nx,ny,fs[0],fs[1]]);}}}return null;}function mv(next){if(!next)return;if(next[0]>mx&&me.tank.direction!=="right")me.turn("right");else if(next[0]<mx&&me.tank.direction!=="left")me.turn("left");else if(next[1]>my&&me.tank.direction!=="down")me.turn("down");else if(next[1]<my&&me.tank.direction!=="up")me.turn("up");else me.go();}function dodge(){if(enemy.bullet){var bx=enemy.bullet.position[0],by=enemy.bullet.position[1];if(Math.abs(bx-mx)+Math.abs(by-my)<=2){if(me.tank.direction==="up"||me.tank.direction==="down")me.turn("right");else me.turn("up");me.go();return true;}}return false;}`;

const AMBUSH_CODE = `function onIdle(me,enemy,game){
  var mx=me.tank.position[0],my=me.tank.position[1];
  ${BFS_BLOCK}
  if(dodge())return;
  if(enemy.tank){var ex=enemy.tank.position[0],ey=enemy.tank.position[1],dx=ex-mx,dy=ey-my;
    var sx=Math.abs(dy)<=1&&((dx>0&&me.tank.direction==="right")||(dx<0&&me.tank.direction==="left"));
    var sy=Math.abs(dx)<=1&&((dy>0&&me.tank.direction==="down")||(dy<0&&me.tank.direction==="up"));
    if(sx||sy){me.fire();return;}
    if(Math.abs(dx)+Math.abs(dy)<=4){if(Math.abs(dx)>Math.abs(dy)){if(dx>0&&me.tank.direction!=="right")me.turn("right");else if(dx<0&&me.tank.direction!=="left")me.turn("left");}else{if(dy>0&&me.tank.direction!=="down")me.turn("down");else if(dy<0&&me.tank.direction!=="up")me.turn("up");}me.fire();return;}
  }
  if(game.star){var ssx=game.star[0],ssy=game.star[1],spot=null,bd=99;
    for(var ax=-1;ax<=1;ax++)for(var ay=-1;ay<=1;ay++){if(ax===0&&ay===0)continue;var px=ssx+ax,py=ssy+ay;if(px<0||px>=game.map.length||py<0||py>=game.map[0].length)continue;if(game.map[px][py]==="x"||game.map[px][py]==="~")continue;var d=Math.abs(px-mx)+Math.abs(py-my);if(d<bd){bd=d;spot=[px,py];}}
    if(spot&&bd>0){var n1=bfs(spot[0],spot[1]);if(n1){mv(n1);return;}}
  }
  me.go();
}`;

const SUPPRESS_CODE = `function onIdle(me,enemy,game){
  var mx=me.tank.position[0],my=me.tank.position[1];
  ${BFS_BLOCK}
  if(dodge())return;
  if(me.skill&&me.skill.remainingCooldownFrames===0&&enemy.tank){var d0=Math.abs(enemy.tank.position[0]-mx)+Math.abs(enemy.tank.position[1]-my);if(d0<=4){me.shield();return;}}
  if(enemy.tank){var ex=enemy.tank.position[0],ey=enemy.tank.position[1],dx=ex-mx,dy=ey-my;
    var sx=Math.abs(dy)<=1&&((dx>0&&me.tank.direction==="right")||(dx<0&&me.tank.direction==="left"));
    var sy=Math.abs(dx)<=1&&((dy>0&&me.tank.direction==="down")||(dy<0&&me.tank.direction==="up"));
    if(sx||sy){me.fire();return;}
    var n2=bfs(ex,ey);if(n2){mv(n2);}return;
  }
  if(game.star){var n3=bfs(game.star[0],game.star[1]);if(n3){mv(n3);return;}}
  me.go();
}`;

const RAID_CODE = `function onIdle(me,enemy,game){
  var mx=me.tank.position[0],my=me.tank.position[1];
  ${BFS_BLOCK}
  if(dodge())return;
  if(enemy.tank){var ex=enemy.tank.position[0],ey=enemy.tank.position[1],dx=ex-mx,dy=ey-my;
    var sx=Math.abs(dy)<=1&&((dx>0&&me.tank.direction==="right")||(dx<0&&me.tank.direction==="left"));
    var sy=Math.abs(dx)<=1&&((dy>0&&me.tank.direction==="down")||(dy<0&&me.tank.direction==="up"));
    if(sx||sy){me.fire();return;}
    if(Math.abs(dx)+Math.abs(dy)<=2&&me.tank.hp<=2){var rdx=dx>0?-1:1;if(me.tank.direction!==(rdx>0?"right":"left"))me.turn(rdx>0?"right":"left");else me.go();return;}
  }
  if(game.star){var n4=bfs(game.star[0],game.star[1]);if(n4){mv(n4);return;}}
  me.go();
}`;

const TURTLENECK_CODE = `function onIdle(me,enemy,game){
  var mx=me.tank.position[0],my=me.tank.position[1];
  ${BFS_BLOCK}
  if(me.skill&&me.skill.remainingCooldownFrames===0&&enemy.bullet){var bx=enemy.bullet.position[0],by=enemy.bullet.position[1];if(Math.abs(bx-mx)+Math.abs(by-my)<=3){me.shield();return;}}
  if(dodge())return;
  if(enemy.tank){var ex=enemy.tank.position[0],ey=enemy.tank.position[1],dx=ex-mx,dy=ey-my;
    var sx=Math.abs(dy)<=1&&((dx>0&&me.tank.direction==="right")||(dx<0&&me.tank.direction==="left"));
    var sy=Math.abs(dx)<=1&&((dy>0&&me.tank.direction==="down")||(dy<0&&me.tank.direction==="up"));
    if(sx||sy){me.fire();return;}
  }
  if(game.star){var d5=Math.abs(game.star[0]-mx)+Math.abs(game.star[1]-my);if(d5<=5){var n5=bfs(game.star[0],game.star[1]);if(n5){mv(n5);return;}}}
  var nearWall=false;if(mx>0&&game.map[mx-1][my]==="x")nearWall=true;if(mx<game.map.length-1&&game.map[mx+1][my]==="x")nearWall=true;if(my>0&&game.map[mx][my-1]==="x")nearWall=true;if(my<game.map[0].length-1&&game.map[mx][my+1]==="x")nearWall=true;
  if(!nearWall){var wt=null,wd=99;for(var wx=0;wx<game.map.length;wx++)for(var wy=0;wy<game.map[0].length;wy++){if(game.map[wx][wy]==="x"){var wd2=Math.abs(wx-mx)+Math.abs(wy-my);if(wd2<wd&&wd2>0){wd=wd2;wt=[wx,wy];}}}if(wt){for(var wdx=0;wdx<game.map.length;wdx++)for(var wdy=0;wdy<game.map[0].length;wdy++){if(Math.abs(wdx-wt[0])+Math.abs(wdy-wt[1])===1&&game.map[wdx][wdy]!=="x"&&game.map[wdx][wdy]!=="~"&&game.map[wdx][wdy]!=="t"){var n6=bfs(wdx,wdy);if(n6){mv(n6);return;}}}}}
  me.go();
}`;

export const STRATEGY_POOL: Record<string, StrategyBot> = {
  ambush: { style: "ambush", name: "Ambusher", skill: "shield", code: AMBUSH_CODE },
  suppress: { style: "suppress", name: "Suppressor", skill: "shield", code: SUPPRESS_CODE },
  raid: { style: "raid", name: "Raider", skill: "boost", code: RAID_CODE },
  turtleneck: { style: "turtleneck", name: "Turtleneck", skill: "shield", code: TURTLENECK_CODE },
};

export function getStrategyBot(style: string): StrategyBot | undefined {
  return STRATEGY_POOL[style];
}

export function listStrategyBots(): Omit<StrategyBot, "code">[] {
  return Object.values(STRATEGY_POOL).map(({ code, ...rest }) => rest);
}
