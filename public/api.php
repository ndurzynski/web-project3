<?php
$GLOBALS['requestStart']=microtime(true);
ini_set('display_errors','0');
ini_set('session.use_strict_mode','1');
session_name('santa_workshop');
session_set_cookie_params(['httponly'=>true,'secure'=>!empty($_SERVER['HTTPS'])&&$_SERVER['HTTPS']!=='off','samesite'=>'Lax','path'=>rtrim(dirname($_SERVER['SCRIPT_NAME']),'/').'/']);
session_start();
if(empty($_SESSION['csrf']))$_SESSION['csrf']=bin2hex(random_bytes(24));
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
require __DIR__.'/../src/api.php';
try {
    $result=handleApi($GLOBALS['forcedAction']??($_GET['action']??'me'));
    echo json_encode(['ok'=>true,'csrf'=>$_SESSION['csrf']]+$result,JSON_UNESCAPED_SLASHES|JSON_INVALID_UTF8_SUBSTITUTE);
} catch(Throwable $e) {
    if($e instanceof ApiError){$code=$e->status;$message=$e->getMessage();}
    elseif($e instanceof DomainException){$code=422;$message=$e->getMessage();}
    elseif($e instanceof PDOException){$code=503;$message='Database is unavailable. Nothing was confirmed saved. Try again later.';error_log('Santa database request failed.');}
    else{$code=500;$message='The request failed. Try again later.';error_log('Santa request failed: '.get_class($e));}
    http_response_code($code);echo json_encode(['ok'=>false,'error'=>['code'=>$code,'message'=>$message],'csrf'=>$_SESSION['csrf']]);
}
