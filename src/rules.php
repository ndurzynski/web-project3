<?php
// Shared server rules. The browser cannot choose a starting board or award a win.
function solved(array $board): bool { $n=count($board); foreach($board as $i=>$v) if($v!==($i+1)%$n)return false;return true; }
function replay(array $board,int $size,array $moves): array {
    if(count($moves)>20000)throw new DomainException('Too many moves.');
    foreach($moves as $tile){
        if(!is_int($tile)||$tile<1||$tile>=$size*$size)throw new DomainException('Invalid tile.');
        $i=array_search($tile,$board,true);$z=array_search(0,$board,true);
        if($i===false||abs(intdiv($i,$size)-intdiv($z,$size))+abs($i%$size-$z%$size)!==1)throw new DomainException('Illegal move.');
        $board[$z]=$tile;$board[$i]=0;
    }
    return $board;
}
function allowance(string $difficulty): int {return ['easy'=>6,'normal'=>4,'hard'=>2][$difficulty];}
function applyCompletedRun(array $completed): string {
    if(count($completed)<3)return 'normal';$recent=array_slice($completed,-3);
    $seconds=array_sum(array_column($recent,'seconds'))/3;$moves=array_sum(array_column($recent,'moves'))/3;
    if($seconds<120&&$moves<100)return 'hard';
    if($seconds>300||$moves>250)return 'easy';return 'normal';
}
function themeFor(int $hour): string {return $hour>=6&&$hour<18?'day':'night';}
function generatePuzzle(int $size,string $difficulty): array {
    $board=range(1,$size*$size-1);$board[]=0;$solution=[];$previous=-1;
    $depth=['easy'=>3,'normal'=>6,'hard'=>12][$difficulty];
    for($k=0;$k<$depth;$k++){
        $z=array_search(0,$board,true);$r=intdiv($z,$size);$c=$z%$size;$targets=[];
        for($i=0;$i<$size;$i++){if($i!==$c&&$r*$size+$i!==$previous)$targets[]=$r*$size+$i;if($i!==$r&&$i*$size+$c!==$previous)$targets[]=$i*$size+$c;}
        $target=$targets[random_int(0,count($targets)-1)];$step=intdiv($target,$size)===$r?($target>$z?1:-1):($target>$z?$size:-$size);
        $tiles=[];for($i=$z+$step;$step>0?$i<=$target:$i>=$target;$i+=$step)$tiles[]=$board[$i];
        $previous=$z;foreach($tiles as $tile){$board=replay($board,$size,[$tile]);array_unshift($solution,$tile);}
    }
    if(solved($board)){$z=count($board)-1;$tile=$board[$z-1];$board=replay($board,$size,[$tile]);array_unshift($solution,$tile);}
    return ['board'=>$board,'solution'=>$solution,'depth'=>$depth];
}
