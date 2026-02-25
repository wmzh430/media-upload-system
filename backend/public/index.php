<?php
declare(strict_types=1);

require dirname(__DIR__).'/vendor/autoload.php';

use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\RouteCollection;
use Symfony\Component\Routing\Route;
use Symfony\Component\Routing\RequestContext;
use Symfony\Component\Routing\Matcher\UrlMatcher;

$request = Request::createFromGlobals();

// CORS preflight
if ($request->getMethod() === 'OPTIONS') {
  $res = new Response('', 204);
  $res->headers->set('Access-Control-Allow-Origin', '*');
  $res->headers->set('Access-Control-Allow-Headers', 'Content-Type,X-Chunk-Index,X-Total-Chunks,X-File-Name');
  $res->headers->set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  $res->send();
  exit;
}

$routes = new RouteCollection();
$routes->add('upload_init', new Route('/api/uploads/init', ['_controller' => ['init']], [], [], '', [], ['POST']));
$routes->add('upload_chunk', new Route('/api/uploads/{uploadId}/chunk', ['_controller' => ['chunk']], [], [], '', [], ['POST']));
$routes->add('upload_finalize', new Route('/api/uploads/{uploadId}/finalize', ['_controller' => ['finalize']], [], [], '', [], ['POST']));
$routes->add('upload_status', new Route('/api/uploads/{uploadId}/status', ['_controller' => ['status']], [], [], '', [], ['GET']));

$context = (new RequestContext())->fromRequest($request);
$matcher = new UrlMatcher($routes, $context);

try {
  $params = $matcher->match($request->getPathInfo());
  $uploadId = $params['uploadId'] ?? null;
  $action = $params['_controller'][0] ?? null;

  $storageRoot = dirname(__DIR__).'/storage';
  $tmpRoot = dirname(__DIR__).'/var/tmp_uploads';
  @mkdir($storageRoot, 0777, true);
  @mkdir($tmpRoot, 0777, true);

  // Optional Redis (set REDIS_URL or use local 6379)
  $redis = null;
  try {
    $redisUrl = getenv('REDIS_URL') ?: 'tcp://127.0.0.1:6379';
    $redis = new Predis\Client($redisUrl);
    $redis->ping();
  } catch (Throwable $e) { $redis = null; }

  $svc = new App\Service\UploadService($tmpRoot, $storageRoot, $redis);
  $ctrl = new App\Controller\UploadController($svc);

  switch ($action) {
    case 'init': $resp = $ctrl->init($request); break;
    case 'chunk': $resp = $ctrl->chunk($request, (string)$uploadId); break;
    case 'finalize': $resp = $ctrl->finalize($request, (string)$uploadId); break;
    case 'status': $resp = $ctrl->status($request, (string)$uploadId); break;
    default: $resp = new Response('Not Found', 404);
  }
} catch (Symfony\Component\Routing\Exception\ResourceNotFoundException $e) {
  $resp = new Response('Not Found', 404);
} catch (Throwable $e) {
  $resp = new Response('Server Error: '.$e->getMessage(), 500);
}

$resp->headers->set('Access-Control-Allow-Origin', '*');
$resp->headers->set('Access-Control-Allow-Headers', 'Content-Type,X-Chunk-Index,X-Total-Chunks,X-File-Name');
$resp->headers->set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');

$resp->send();
