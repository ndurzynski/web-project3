<?php
require_once __DIR__.'/rules.php';
class ApiError extends RuntimeException {public $status;function __construct($status,$message){parent::__construct($message);$this->status=$status;}}
function reject($status,$message){throw new ApiError($status,$message);}
function db(): PDO {
    $file=getenv('PUZZLE_CONFIG_FILE');$c=$file?require $file:[];
    // Default private location is outside the application folder.
    if(!$file&&is_file(dirname(__DIR__,2).'/puzzle-config.php'))$c=require dirname(__DIR__,2).'/puzzle-config.php';
    foreach(['host','port','name','user','pass'] as $key){$v=getenv('PUZZLE_DB_'.strtoupper($key));if($v!==false)$c[$key]=$v;}
    if(empty($c['name'])||empty($c['user']))reject(503,'Database is not configured. Play for this visit or try again later.');
    $dsn=!empty($c['socket'])?'mysql:unix_socket='.$c['socket']:'mysql:host='.$c['host'].';port='.($c['port']??3306);
    return new PDO($dsn.';dbname='.$c['name'].';charset=utf8mb4',$c['user'],$c['pass']??'',[
        PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_EMULATE_PREPARES=>false,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
}
function query(PDO $db,string $sql,array $params=[]): PDOStatement {$s=$db->prepare($sql);$s->execute($params);return $s;}
function body(): array {
    if((int)($_SERVER['CONTENT_LENGTH']??0)>250000)reject(413,'Request is too large.');
    if(stripos($_SERVER['CONTENT_TYPE']??'','application/json')!==0)reject(415,'Send JSON.');
    try{$b=json_decode(file_get_contents('php://input'),true,512,JSON_THROW_ON_ERROR);}catch(JsonException $e){reject(400,'Malformed JSON.');}
    if(!is_array($b)||array_is_list($b)&&$b!==[])reject(400,'Expected a JSON object.');return $b;
}
function intField(array $b,string $key): int {if(!isset($b[$key])||!is_int($b[$key]))reject(422,'Invalid '.$key.'.');return $b[$key];}
function choice(array $b,string $key,array $choices): string {if(!isset($b[$key])||!is_string($b[$key])||!in_array($b[$key],$choices,true))reject(422,'Invalid '.$key.'.');return $b[$key];}
function movesField(array $b): array {if(!isset($b['moves'])||!is_array($b['moves'])||!array_is_list($b['moves']))reject(422,'Invalid moves.');return $b['moves'];}
function identity(): int {if(empty($_SESSION['uid']))reject(401,'Sign in first.');return (int)$_SESSION['uid'];}
function profile(PDO $db,int $uid,bool $lock=false): array {
    $p=query($db,'SELECT user_id,display_name,difficulty,magic,story FROM sw_profiles WHERE user_id=?'.($lock?' FOR UPDATE':''),[$uid])->fetch();
    if(!$p)reject(401,'Sign in again.');foreach(['user_id','magic','story'] as $k)$p[$k]=(int)$p[$k];return $p;
}
function account(PDO $db,int $uid): array {
    return ['authenticated'=>true,'profile'=>profile($db,$uid),'preferences'=>query($db,'SELECT theme,music,last_theme,theme_hour FROM sw_preferences WHERE user_id=?',[$uid])->fetch(),
        'inventory'=>query($db,'SELECT gift,earned_at FROM sw_inventory WHERE user_id=? ORDER BY earned_at,gift',[$uid])->fetchAll()];
}
function logEvent(PDO $db,int $uid,?int $sid,string $event,array $details=[],?string $key=null): void {
    query($db,'INSERT INTO sw_analytics(user_id,session_id,event,request_key,duration_ms,details) VALUES(?,?,?,?,?,?)',[$uid,$sid,$event,$key,(microtime(true)-$GLOBALS['requestStart'])*1000,json_encode($details)]);
}
function runRow(PDO $db,int $uid,int $sid,bool $allowEnded=false): array {
    $row=query($db,'SELECT s.*,p.configuration,p.solution_path,p.size,p.mode,p.difficulty,p.shuffle_depth FROM sw_sessions s JOIN sw_puzzles p ON p.id=s.puzzle_id WHERE s.id=? AND s.user_id=? FOR UPDATE',[$sid,$uid])->fetch();
    if(!$row)reject(404,'Game not found.');if(!$allowEnded&&$row['status']!=='active')reject(409,'This game has ended.');return $row;
}
function validateMoves(array $row,array $moves): array {
    $saved=json_decode($row['moves'],true);
    if(count($moves)<count($saved)||array_slice($moves,0,count($saved))!==$saved)reject(409,'Move history is older than the saved game.');
    return replay(json_decode($row['configuration'],true),(int)$row['size'],$moves);
}
function saveProgress(PDO $db,array $row,array $moves,string $status): void {
    query($db,'UPDATE sw_sessions SET moves=?,move_count=?,elapsed_ms=GREATEST(0,TIMESTAMPDIFF(MICROSECOND,started_at,NOW(6)) DIV 1000),status=?,ended_at=IF(?="active",NULL,NOW(6)) WHERE id=?',
        [json_encode($moves),count($moves),$status,$status,$row['id']]);
}
function newRun(PDO $db,int $uid,array $p,array $b,?array $reset=null): array {
    $size=$reset?(int)$reset['size']:intField($b,'size');if(!in_array($size,[3,4,6,8,10],true))reject(422,'Invalid board size.');
    $mode=$reset?$reset['mode']:choice($b,'mode',['workshop','village','gifts']);
    $selection=$reset?($reset['adaptive']?'adaptive':$reset['difficulty']):choice($b,'difficulty',['easy','normal','hard','adaptive']);
    $difficulty=$selection==='adaptive'?$p['difficulty']:$selection;
    query($db,'UPDATE sw_sessions SET status="abandoned",ended_at=NOW(6),elapsed_ms=GREATEST(0,TIMESTAMPDIFF(MICROSECOND,started_at,NOW(6)) DIV 1000) WHERE user_id=? AND status="active"',[$uid]);
    if($reset){$puzzleId=(int)$reset['puzzle_id'];$board=json_decode($reset['configuration'],true);$difficulty=$reset['difficulty'];}
    else{$generated=generatePuzzle($size,$difficulty);$board=$generated['board'];
        query($db,'INSERT INTO sw_puzzles(size,mode,difficulty,configuration,solution_path,shuffle_depth) VALUES(?,?,?,?,?,?)',[$size,$mode,$difficulty,json_encode($board),json_encode($generated['solution']),$generated['depth']]);$puzzleId=(int)$db->lastInsertId();}
    query($db,'INSERT INTO sw_sessions(user_id,puzzle_id,moves,adaptive) VALUES(?,?,?,?)',[$uid,$puzzleId,'[]',$selection==='adaptive'?1:0]);$id=(int)$db->lastInsertId();
    $hour=(int)(new DateTimeImmutable('now',new DateTimeZone('America/New_York')))->format('G');$theme=themeFor($hour);
    query($db,'UPDATE sw_preferences SET last_theme=?,theme_hour=? WHERE user_id=?',[$theme,$hour,$uid]);
    logEvent($db,$uid,$id,$reset?'reset':'start',['size'=>$size,'mode'=>$mode,'difficulty'=>$difficulty,'theme_hour'=>$hour]);
    return ['id'=>$id,'size'=>$size,'mode'=>$mode,'difficulty'=>$difficulty,'board'=>$board,'allowance'=>allowance($difficulty),'assists'=>0,'theme'=>$theme,'started_at'=>gmdate('c')];
}
function handleApi(string $action): array {
    $get=in_array($action,['me','history','scores','analytics'],true);
    if($_SERVER['REQUEST_METHOD']!==($get?'GET':'POST'))reject(405,'Wrong request method.');
    $b=$get?[]:body();
    if(!$get&&!hash_equals($_SESSION['csrf'],$_SERVER['HTTP_X_CSRF_TOKEN']??''))reject(403,'Refresh the page and try again.');
    if($action==='me'&&empty($_SESSION['uid']))return ['authenticated'=>false];
    $db=db();
    if(in_array($action,['register','login'],true)){
        $username=$b['username']??'';$password=$b['password']??'';
        if(!is_string($username)||!preg_match('/^[A-Za-z0-9_]{3,24}$/D',$username)||!is_string($password)||strlen($password)<10||strlen($password)>128)reject(422,'Use a 3 to 24 character username and a 10 to 128 character password.');
        if($action==='register'){
            $name=$b['display_name']??$username;if(!is_string($name)||strlen(trim($name))<1||strlen($name)>40)reject(422,'Name must be 1 to 40 bytes.');
            $db->beginTransaction();
            if(query($db,'SELECT id FROM sw_users WHERE username=?',[$username])->fetch())reject(409,'Username is already taken.');
            query($db,'INSERT INTO sw_users(username) VALUES(?)',[$username]);$uid=(int)$db->lastInsertId();
            query($db,'INSERT INTO sw_auth(user_id,password_hash) VALUES(?,?)',[$uid,password_hash($password,PASSWORD_DEFAULT)]);
            query($db,'INSERT INTO sw_profiles(user_id,display_name) VALUES(?,?)',[$uid,trim($name)]);
            query($db,'INSERT INTO sw_preferences(user_id) VALUES(?)',[$uid]);$db->commit();
        }else{
            $row=query($db,'SELECT a.*,u.id FROM sw_auth a JOIN sw_users u ON u.id=a.user_id WHERE u.username=?',[$username])->fetch();
            if($row&&$row['locked_until']&&strtotime($row['locked_until'])>time())reject(429,'Too many attempts. Try again in 5 minutes.');
            if(!$row||!password_verify($password,$row['password_hash'])){
                if($row)query($db,'UPDATE sw_auth SET failures=failures+1,locked_until=IF(failures>=5,DATE_ADD(NOW(),INTERVAL 5 MINUTE),NULL) WHERE user_id=?',[$row['id']]);
                reject(401,'Username or password is incorrect.');
            }
            $uid=(int)$row['id'];query($db,'UPDATE sw_auth SET failures=0,locked_until=NULL WHERE user_id=?',[$uid]);
        }
        session_regenerate_id(true);$_SESSION['uid']=$uid;$_SESSION['csrf']=bin2hex(random_bytes(24));return account($db,$uid);
    }
    $uid=identity();
    if($action==='me')return account($db,$uid);
    if($action==='logout'){$_SESSION=[];session_regenerate_id(true);$_SESSION['csrf']=bin2hex(random_bytes(24));return ['authenticated'=>false];}
    if($action==='preferences'){
        $theme=choice($b,'theme',['auto','day','night']);if(!isset($b['music'])||!is_bool($b['music']))reject(422,'Invalid music preference.');
        query($db,'UPDATE sw_preferences SET theme=?,music=? WHERE user_id=?',[$theme,$b['music']?1:0,$uid]);return account($db,$uid);
    }
    if($action==='history')return ['history'=>query($db,'SELECT s.id,s.status,s.move_count,s.elapsed_ms,s.assists,s.started_at,s.ended_at,p.size,p.mode,p.difficulty,s.adaptive FROM sw_sessions s JOIN sw_puzzles p ON p.id=s.puzzle_id WHERE user_id=? ORDER BY s.id DESC LIMIT 100',[$uid])->fetchAll()];
    if($action==='scores'){
        $size=isset($_GET['size'])?filter_var($_GET['size'],FILTER_VALIDATE_INT):4;
        $mode=$_GET['mode']??'workshop';$difficulty=$_GET['difficulty']??'normal';$assisted=$_GET['assisted']??'0';
        if(!in_array($size,[3,4,6,8,10],true)||!in_array($mode,['workshop','village','gifts'],true)||!in_array($difficulty,['easy','normal','hard'],true)||!in_array($assisted,['0','1'],true))reject(422,'Invalid ranking group.');
        return ['group'=>compact('size','mode','difficulty','assisted'),'scores'=>query($db,'SELECT s.id,u.display_name,s.move_count,s.elapsed_ms,s.ended_at FROM sw_sessions s JOIN sw_profiles u ON u.user_id=s.user_id JOIN sw_puzzles p ON p.id=s.puzzle_id WHERE s.status="completed" AND p.size=? AND p.mode=? AND p.difficulty=? AND (s.assists>0)=? ORDER BY s.move_count,s.elapsed_ms,s.id LIMIT 25',[$size,$mode,$difficulty,(int)$assisted])->fetchAll()];
    }
    if($action==='analytics')return [
        'groups'=>query($db,'SELECT p.size,p.mode,p.difficulty,(s.assists>0) AS assisted,COUNT(*) AS completed,AVG(s.move_count) AS average_moves,AVG(s.elapsed_ms)/1000 AS average_seconds,MIN(s.elapsed_ms)/1000 AS best_seconds FROM sw_sessions s JOIN sw_puzzles p ON p.id=s.puzzle_id WHERE s.user_id=? AND s.status="completed" GROUP BY p.size,p.mode,p.difficulty,(s.assists>0)',[$uid])->fetchAll(),
        'behavior'=>query($db,'SELECT event,COUNT(*) AS samples,AVG(duration_ms) AS average_request_ms FROM sw_analytics WHERE user_id=? GROUP BY event',[$uid])->fetchAll(),
        'popularity'=>query($db,'SELECT p.mode,COUNT(*) AS sessions FROM sw_sessions s JOIN sw_puzzles p ON p.id=s.puzzle_id WHERE s.user_id=? GROUP BY p.mode',[$uid])->fetchAll()];
    $db->beginTransaction();$p=profile($db,$uid,true);
    if($action==='story'){$chapter=intField($b,'chapter');if($chapter<0||$chapter>$p['story']||$chapter>3)reject(409,'Complete more puzzles to read this chapter.');$db->commit();return ['chapter'=>$chapter];}
    if($action==='start'){$run=newRun($db,$uid,$p,$b);$db->commit();return ['run'=>$run]+account($db,$uid);}
    if(!in_array($action,['checkpoint','abandon','reset','assist','finish'],true))reject(404,'Unknown action.');
    $row=runRow($db,$uid,intField($b,'session_id'),$action==='reset');$moves=movesField($b);$board=validateMoves($row,$moves);
    if($action==='finish'){
        if(!solved($board)||count($moves)<1)reject(422,'The move history does not solve this puzzle.');
        saveProgress($db,$row,$moves,'completed');
        $history=query($db,'SELECT elapsed_ms/1000 AS seconds,move_count AS moves FROM (SELECT elapsed_ms,move_count,id FROM sw_sessions WHERE user_id=? AND status="completed" ORDER BY id DESC LIMIT 3) recent ORDER BY id',[$uid])->fetchAll();
        $difficulty=applyCompletedRun($history);
        query($db,'UPDATE sw_profiles SET difficulty=?,magic=magic+2,story=LEAST(3,story+1) WHERE user_id=?',[$difficulty,$uid]);
        $gifts=['first_finish'];if(count($history)>=3)$gifts[]='three_finished';
        if((int)$row['assists']===0)$gifts[]='no_magic';if((int)$row['size']>=6)$gifts[]='large_puzzle';
        foreach($gifts as $gift)query($db,'INSERT IGNORE INTO sw_inventory(user_id,gift,session_id) VALUES(?,?,?)',[$uid,$gift,$row['id']]);
        logEvent($db,$uid,(int)$row['id'],'complete',['moves'=>count($moves),'next_difficulty'=>$difficulty]);
        $db->commit();return ['saved'=>true]+account($db,$uid);
    }
    if($action==='assist'){
        $kind=choice($b,'kind',['hint','preview']);$key=$b['request_id']??'';
        if(!is_string($key)||!preg_match('/^[a-zA-Z0-9_-]{1,64}$/D',$key))reject(422,'Invalid request ID.');
        if(query($db,'SELECT id FROM sw_analytics WHERE session_id=? AND request_key=?',[$row['id'],$key])->fetch())reject(409,'This assistance request was already used.');
        if((int)$row['assists']>=allowance($row['difficulty'])||$p['magic']<1)reject(409,'No magic uses remain. Complete a puzzle to earn more.');
        if(solved($board))reject(409,'The puzzle is already solved.');
        query($db,'UPDATE sw_profiles SET magic=magic-1 WHERE user_id=?',[$uid]);query($db,'UPDATE sw_sessions SET assists=assists+1 WHERE id=?',[$row['id']]);saveProgress($db,$row,$moves,'active');
        $path=array_merge(array_reverse($moves),json_decode($row['solution_path'],true));
        // Cancel immediate reversals so the hint does not send the player back and forth.
        $reduced=[];foreach($path as $tile){if($reduced&&end($reduced)===$tile)array_pop($reduced);else $reduced[]=$tile;}
        logEvent($db,$uid,(int)$row['id'],'assist',['kind'=>$kind],$key);$db->commit();
        return ['tile'=>$kind==='hint'?($reduced[0]??null):null,'seconds'=>$kind==='hint'?3:5,'assists'=>(int)$row['assists']+1]+account($db,$uid);
    }
    if($row['status']==='active')saveProgress($db,$row,$moves,$action==='checkpoint'?'active':'abandoned');
    if($action==='reset'){$run=newRun($db,$uid,$p,$b,$row);$db->commit();return ['run'=>$run]+account($db,$uid);}
    logEvent($db,$uid,(int)$row['id'],$action,['moves'=>count($moves)]);$db->commit();return ['saved'=>true];
}
