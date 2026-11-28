#import <Foundation/Foundation.h>
#import <CommonCrypto/CommonDigest.h>

static NSString *const RepoAPI = @"https://api.github.com/repos/100ratings/quintaculator/";
static NSString *const RepoRaw = @"https://raw.githubusercontent.com/100ratings/quintaculator/";
static NSString *const ActiveKey = @"quintaculator.web.release";

static NSArray<NSString *> *RequiredFiles(void) {
  return @[@"index.html", @"style.css", @"quinta.css", @"app.js", @"quinta.js",
           @"updates.js", @"sw.js", @"manifest.webmanifest", @"version.json", @"calc-icon.png"];
}
static BOOL Matches(NSString *value, NSString *pattern) {
  if (![value isKindOfClass:NSString.class]) return NO;
  return [value rangeOfString:pattern options:NSRegularExpressionSearch].location != NSNotFound;
}
static BOOL IsVersion(NSString *value) { return Matches(value, @"^[0-9]{1,9}\\.[0-9]{1,9}\\.[0-9]{1,9}$"); }
static BOOL IsSHA(NSString *value) { return Matches(value, @"^[0-9a-f]{40}$"); }
static NSComparisonResult CompareVersion(NSString *a, NSString *b) {
  NSArray *aa = [a componentsSeparatedByString:@"."], *bb = [b componentsSeparatedByString:@"."];
  for (NSUInteger i=0; i<3; i++) {
    long long x = [aa[i] longLongValue], y = [bb[i] longLongValue];
    if (x < y) return NSOrderedAscending;
    if (x > y) return NSOrderedDescending;
  }
  return NSOrderedSame;
}
static NSError *Failure(NSString *reason) {
  return [NSError errorWithDomain:@"QuintaculatorUpdates" code:1 userInfo:@{NSLocalizedDescriptionKey:reason}];
}
static NSDictionary *ReadDictionary(NSData *data) {
  if (!data) return nil;
  id result = [NSJSONSerialization JSONObjectWithData:data options:0 error:NULL];
  return [result isKindOfClass:NSDictionary.class] ? result : nil;
}
static NSString *VersionAt(NSURL *root) {
  NSString *value = ReadDictionary([NSData dataWithContentsOfURL:[root URLByAppendingPathComponent:@"version.json"]])[@"version"];
  return IsVersion(value) ? value : nil;
}
static BOOL ValidWebRoot(NSURL *root) {
  if (!VersionAt(root)) return NO;
  for (NSString *path in RequiredFiles()) {
    BOOL directory = NO;
    if (![NSFileManager.defaultManager fileExistsAtPath:[root URLByAppendingPathComponent:path].path isDirectory:&directory] || directory) return NO;
  }
  return YES;
}
static NSString *GitBlobSHA(NSData *data) {
  NSString *prefix = [NSString stringWithFormat:@"blob %lu", (unsigned long)data.length];
  NSMutableData *input = [NSMutableData dataWithData:[prefix dataUsingEncoding:NSUTF8StringEncoding]];
  unsigned char zero = 0;
  [input appendBytes:&zero length:1]; [input appendData:data];
  unsigned char digest[CC_SHA1_DIGEST_LENGTH];
  CC_SHA1(input.bytes, (CC_LONG)input.length, digest);
  NSMutableString *hex = [NSMutableString stringWithCapacity:40];
  for (int i=0;i<CC_SHA1_DIGEST_LENGTH;i++) [hex appendFormat:@"%02x", digest[i]];
  return hex;
}
static BOOL WebPath(NSString *path) {
  if (![path isKindOfClass:NSString.class] || path.length == 0 || path.length > 1024 || [path hasPrefix:@"/"] ||
      [path containsString:@"\\"] || [path containsString:@"\n"]) return NO;
  for (NSString *part in path.pathComponents) {
    if ([part hasPrefix:@"."] || [@[@"scripts",@"tests",@"docs",@"ios",@"node_modules"] containsObject:part]) return NO;
  }
  static NSSet *extensions;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    extensions = [NSSet setWithArray:@[@"html",@"css",@"js",@"mjs",@"json",@"webmanifest",@"png",@"svg",@"jpg",@"jpeg",@"webp",@"gif",@"ico",@"woff",@"woff2",@"ttf",@"otf",@"mp3",@"wav",@"m4a",@"ogg",@"mp4",@"webm",@"wasm"]];
  });
  return [extensions containsObject:path.pathExtension.lowercaseString];
}
static NSURL *RawURL(NSString *commit, NSString *path) {
  NSMutableArray *encoded = [NSMutableArray array];
  NSCharacterSet *safe = [NSCharacterSet characterSetWithCharactersInString:@"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~"];
  for (NSString *component in path.pathComponents)
    [encoded addObject:[component stringByAddingPercentEncodingWithAllowedCharacters:safe]];
  return [NSURL URLWithString:[NSString stringWithFormat:@"%@%@/%@", RepoRaw, commit, [encoded componentsJoinedByString:@"/"]]];
}

@interface NativeUpdateStore : NSObject
@property(nonatomic, strong, readonly) NSURL *root;
@property(nonatomic, strong, readonly) NSString *version;
- (NSDictionary *)check:(BOOL)manual error:(NSError **)error;
- (NSDictionary *)apply:(NSError **)error;
@end

@interface NativeUpdateStore ()
@property(nonatomic, strong, readwrite) NSURL *root;
@property(nonatomic, strong, readwrite) NSString *version;
@property(nonatomic, strong) NSURL *bundleRoot;
@property(nonatomic, strong) NSURL *supportRoot;
@property(nonatomic, strong) NSURLSession *session;
@property(nonatomic, strong) NSDictionary *candidate;
@property(nonatomic, strong) NSDictionary *cachedCheck;
@property(nonatomic, strong) NSError *cachedError;
@property(nonatomic) BOOL checked;
@end

@implementation NativeUpdateStore
- (instancetype)init {
  self = [super init];
  if (!self) return nil;
  self.bundleRoot = [NSBundle.mainBundle.resourceURL URLByAppendingPathComponent:@"web" isDirectory:YES];
  self.root = self.bundleRoot;
  self.version = VersionAt(self.bundleRoot) ?: @"1.0.0";
  NSURL *support = [NSFileManager.defaultManager URLsForDirectory:NSApplicationSupportDirectory inDomains:NSUserDomainMask].firstObject;
  self.supportRoot = [support URLByAppendingPathComponent:@"QuintaculatorWeb" isDirectory:YES];
  [NSFileManager.defaultManager createDirectoryAtURL:self.supportRoot withIntermediateDirectories:YES attributes:nil error:NULL];
  [self.supportRoot setResourceValue:@YES forKey:NSURLIsExcludedFromBackupKey error:NULL];
  NSDictionary *record = [NSUserDefaults.standardUserDefaults dictionaryForKey:ActiveKey];
  for (id value in @[record[@"active"] ?: @{}, record[@"previous"] ?: @{}]) {
    if (![value isKindOfClass:NSDictionary.class]) continue;
    NSString *sha = value[@"commit"], *version = value[@"version"];
    if (!IsSHA(sha) || !IsVersion(version) || CompareVersion(version,self.version)==NSOrderedAscending) continue;
    NSURL *dir = [self.supportRoot URLByAppendingPathComponent:sha isDirectory:YES];
    if (ValidWebRoot(dir) && [VersionAt(dir) isEqualToString:version]) { self.root = dir; self.version = version; break; }
  }
  NSURLSessionConfiguration *cfg = NSURLSessionConfiguration.ephemeralSessionConfiguration;
  cfg.requestCachePolicy = NSURLRequestReloadIgnoringLocalCacheData;
  cfg.timeoutIntervalForRequest = 10;
  cfg.timeoutIntervalForResource = 20;
  cfg.HTTPAdditionalHeaders = @{@"User-Agent":@"Quintaculator-iOS-Updater", @"Accept":@"*/*", @"Cache-Control":@"no-cache"};
  self.session = [NSURLSession sessionWithConfiguration:cfg];
  return self;
}
- (NSData *)get:(NSURL *)url limit:(NSUInteger)limit error:(NSError **)error {
  NSString *host = url.host.lowercaseString;
  if (![url.scheme isEqualToString:@"https"] || ![@[@"api.github.com",@"raw.githubusercontent.com"] containsObject:host]) {
    if (error) *error = Failure(@"Origem de atualização inválida"); return nil;
  }
  NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:url cachePolicy:NSURLRequestReloadIgnoringLocalCacheData timeoutInterval:10];
  if ([host isEqualToString:@"api.github.com"]) [request setValue:@"application/vnd.github+json" forHTTPHeaderField:@"Accept"];
  dispatch_semaphore_t semaphore = dispatch_semaphore_create(0);
  __block NSData *bytes = nil; __block NSError *failure = nil;
  NSURLSessionDataTask *task = [self.session dataTaskWithRequest:request completionHandler:^(NSData *data, NSURLResponse *response, NSError *e) {
    NSHTTPURLResponse *http = [response isKindOfClass:NSHTTPURLResponse.class] ? (NSHTTPURLResponse *)response : nil;
    if (e) failure = e;
    else if (!http || http.statusCode != 200 || ![http.URL.host.lowercaseString isEqualToString:host] || ![http.URL.scheme isEqualToString:@"https"])
      failure = Failure(@"Servidor de atualização indisponível");
    else if (data.length > limit) failure = Failure(@"Arquivo excede o limite de segurança");
    else bytes = data;
    dispatch_semaphore_signal(semaphore);
  }];
  [task resume];
  if (dispatch_semaphore_wait(semaphore, dispatch_time(DISPATCH_TIME_NOW, 22 * NSEC_PER_SEC)) != 0) {
    [task cancel]; if (error) *error = Failure(@"Tempo limite excedido"); return nil;
  }
  if (!bytes && error) *error = failure ?: Failure(@"Resposta inválida");
  return bytes;
}
- (NSDictionary *)api:(NSString *)path error:(NSError **)error {
  NSDictionary *json = ReadDictionary([self get:[NSURL URLWithString:[RepoAPI stringByAppendingString:path]] limit:4*1024*1024 error:error]);
  if (!json && error && !*error) *error = Failure(@"Resposta inválida do GitHub");
  return json;
}
- (NSDictionary *)check:(BOOL)manual error:(NSError **)error {
  if (self.checked && !manual) {
    if (error) *error = self.cachedError;
    return self.cachedCheck;
  }
  self.checked = YES;
  self.candidate = nil;
  self.cachedCheck = nil;
  self.cachedError = nil;
  NSError *failure = nil;
  NSDictionary *head = [self api:@"git/ref/heads/main" error:&failure];
  id object = head[@"object"];
  NSString *sha = [object isKindOfClass:NSDictionary.class] ? object[@"sha"] : nil;
  if (!IsSHA(sha)) { if (!failure) failure = Failure(@"Revisão inválida"); }
  NSString *remote = nil;
  if (!failure) {
    NSDictionary *metadata = ReadDictionary([self get:RawURL(sha,@"version.json") limit:65536 error:&failure]);
    remote = metadata[@"version"];
    if (!IsVersion(remote) && !failure) failure = Failure(@"Versão inválida");
  }
  if (failure) { self.cachedError = failure; if (error) *error = failure; return nil; }
  if (CompareVersion(remote,self.version)==NSOrderedDescending) self.candidate = @{@"commit":sha,@"version":remote};
  self.cachedCheck = @{@"version":remote,@"current":self.version};
  return self.cachedCheck;
}
- (NSDictionary *)apply:(NSError **)error {
  NSString *commit = self.candidate[@"commit"], *version = self.candidate[@"version"];
  if (!IsSHA(commit) || !IsVersion(version) || CompareVersion(version,self.version)!=NSOrderedDescending) {
    if (error) *error = Failure(@"Nenhuma atualização disponível"); return nil;
  }
  NSError *failure = nil;
  NSDictionary *gitCommit = [self api:[@"git/commits/" stringByAppendingString:commit] error:&failure];
  id tree = gitCommit[@"tree"];
  NSString *treeSHA = [tree isKindOfClass:NSDictionary.class] ? tree[@"sha"] : nil;
  if (!IsSHA(treeSHA)) { if (error) *error = failure ?: Failure(@"Revisão incompleta"); return nil; }
  NSDictionary *payload = [self api:[NSString stringWithFormat:@"git/trees/%@?recursive=1",treeSHA] error:&failure];
  NSArray *entries = payload[@"tree"];
  if (failure || ![entries isKindOfClass:NSArray.class] || [payload[@"truncated"] boolValue]) {
    if (error) *error = failure ?: Failure(@"Lista de arquivos incompleta"); return nil;
  }
  NSMutableArray<NSDictionary *> *files = [NSMutableArray array];
  NSMutableSet *paths = [NSMutableSet set]; NSUInteger total = 0;
  for (id item in entries) {
    if (![item isKindOfClass:NSDictionary.class] || ![item[@"type"] isEqual:@"blob"] || !WebPath(item[@"path"])) continue;
    NSString *path = item[@"path"], *sha = item[@"sha"], *mode = item[@"mode"];
    NSNumber *size = item[@"size"];
    if (!IsSHA(sha) || ![size isKindOfClass:NSNumber.class] || size.longLongValue < 0 || size.unsignedLongLongValue > 20*1024*1024 ||
        ![@[@"100644",@"100755"] containsObject:mode] || [paths containsObject:path]) {
      if (error) *error = Failure(@"Arquivo inseguro na revisão"); return nil;
    }
    total += size.unsignedIntegerValue;
    if (total > 60*1024*1024 || files.count >= 1000) { if (error) *error = Failure(@"Atualização muito grande"); return nil; }
    [paths addObject:path]; [files addObject:item];
  }
  for (NSString *path in RequiredFiles()) if (![paths containsObject:path]) {
    if (error) *error = Failure(@"Atualização incompleta"); return nil;
  }
  NSFileManager *fm = NSFileManager.defaultManager;
  NSURL *stage = [self.supportRoot URLByAppendingPathComponent:[@".stage-" stringByAppendingString:NSUUID.UUID.UUIDString] isDirectory:YES];
  if (![fm createDirectoryAtURL:stage withIntermediateDirectories:YES attributes:nil error:&failure]) {
    if (error) *error = failure; return nil;
  }
  for (NSDictionary *item in files) {
    NSString *path = item[@"path"];
    NSUInteger size = [item[@"size"] unsignedIntegerValue];
    NSData *bytes = [self get:RawURL(commit,path) limit:size error:&failure];
    if (!bytes || bytes.length != size || ![GitBlobSHA(bytes) isEqualToString:item[@"sha"]]) {
      if (!failure) failure = Failure(@"Falha de integridade da atualização");
      break;
    }
    NSURL *target = [stage URLByAppendingPathComponent:path];
    if (![fm createDirectoryAtURL:target.URLByDeletingLastPathComponent withIntermediateDirectories:YES attributes:nil error:&failure] ||
        ![bytes writeToURL:target options:NSDataWritingAtomic error:&failure]) break;
  }
  if (!failure && (!ValidWebRoot(stage) || ![VersionAt(stage) isEqualToString:version]))
    failure = Failure(@"Versão baixada incompleta");
  if (!failure) {
    // Keep the web interface unchanged; use the native adapter only for the existing update controls.
    NSData *adapter = [NSData dataWithContentsOfURL:[NSBundle.mainBundle URLForResource:@"NativeUpdates" withExtension:@"js"]];
    if (!adapter || ![adapter writeToURL:[stage URLByAppendingPathComponent:@"updates.js"] options:NSDataWritingAtomic error:&failure])
      failure = failure ?: Failure(@"Adaptador de atualização indisponível");
  }
  NSURL *release = [self.supportRoot URLByAppendingPathComponent:commit isDirectory:YES];
  if (!failure) {
    if ([fm fileExistsAtPath:release.path] && ![fm removeItemAtURL:release error:&failure]) {}
    if (!failure && ![fm moveItemAtURL:stage toURL:release error:&failure]) {}
  }
  if (failure) { [fm removeItemAtURL:stage error:NULL]; if (error) *error = failure; return nil; }

  NSString *oldCommit = self.root.lastPathComponent;
  NSDictionary *previous = IsSHA(oldCommit) ? @{@"commit":oldCommit,@"version":self.version} : @{};
  NSDictionary *record = @{@"active":@{@"commit":commit,@"version":version},@"previous":previous};
  [NSUserDefaults.standardUserDefaults setObject:record forKey:ActiveKey];
  [NSUserDefaults.standardUserDefaults synchronize];
  self.root = release; self.version = version;
  self.cachedCheck = @{@"version":version,@"current":version};
  self.candidate = nil; self.cachedError = nil; self.checked = YES;
  // Keep the last good download and the current release; the embedded copy is always available.
  for (NSURL *dir in [fm contentsOfDirectoryAtURL:self.supportRoot includingPropertiesForKeys:nil options:0 error:NULL]) {
    NSString *name = dir.lastPathComponent;
    if ((IsSHA(name) && ![name isEqualToString:commit] && ![name isEqualToString:oldCommit]) || [name hasPrefix:@".stage-"])
      [fm removeItemAtURL:dir error:NULL];
  }
  return @{@"version":version};
}
@end

#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>

@interface CalculatorController : UIViewController <WKScriptMessageHandler, WKScriptMessageHandlerWithReply, WKNavigationDelegate>
@property(nonatomic, strong) WKWebView *webView;
@property(nonatomic, strong) NativeUpdateStore *updateStore;
@property(nonatomic, strong) dispatch_queue_t updateQueue;
@end

@implementation CalculatorController
- (void)viewDidLoad {
  [super viewDidLoad];
  self.view.backgroundColor = UIColor.blackColor;
  self.updateStore = [NativeUpdateStore new];
  self.updateQueue = dispatch_queue_create("com.demianmax.quintaculator.update", DISPATCH_QUEUE_SERIAL);
  [self loadWeb];
}
- (void)loadWeb {
  if (self.webView) {
    [self.webView.configuration.userContentController removeScriptMessageHandlerForName:@"persist"];
    [self.webView.configuration.userContentController removeScriptMessageHandlerForName:@"nativeUpdates" contentWorld:WKContentWorld.pageWorld];
    [self.webView removeFromSuperview];
  }
  WKWebViewConfiguration *configuration = [WKWebViewConfiguration new];
  configuration.websiteDataStore = WKWebsiteDataStore.defaultDataStore;
  configuration.allowsInlineMediaPlayback = YES;
  configuration.defaultWebpagePreferences.preferredContentMode = WKContentModeMobile;

  NSURL *webRoot = self.updateStore.root;
  NSString *versionJSON = [NSString stringWithContentsOfURL:[webRoot URLByAppendingPathComponent:@"version.json"] encoding:NSUTF8StringEncoding error:nil];
  if (!versionJSON) versionJSON = @"{\"version\":\"1.0.0\"}";
  NSDictionary *saved = [NSUserDefaults.standardUserDefaults dictionaryForKey:@"quintaculator.web.storage"] ?: @{};
  NSData *serialized = [NSJSONSerialization dataWithJSONObject:saved options:0 error:nil];
  NSString *storageJSON = [[NSString alloc] initWithData:serialized encoding:NSUTF8StringEncoding] ?: @"{}";
  NSString *bridge = [NSString stringWithFormat:
    @"(function(){"
     "try{Object.defineProperty(navigator,'standalone',{value:true,configurable:true});}catch(e){}"
     "const state=%@;"
     "try{const ls=window.localStorage;Object.keys(state).forEach(k=>{ls.setItem(k,state[k]);});"
     "const set=Storage.prototype.setItem,rem=Storage.prototype.removeItem,clear=Storage.prototype.clear;"
     "function sync(){const snapshot={};for(let i=0;i<ls.length;i++){const k=ls.key(i);snapshot[k]=ls.getItem(k);}window.webkit.messageHandlers.persist.postMessage(snapshot);}"
     "Storage.prototype.setItem=function(k,v){set.call(this,k,v);if(this===ls)sync();};"
     "Storage.prototype.removeItem=function(k){rem.call(this,k);if(this===ls)sync();};"
     "Storage.prototype.clear=function(){clear.call(this);if(this===ls)sync();};"
     "}catch(e){"
     "const data=Object.assign({},state);const sync=()=>window.webkit.messageHandlers.persist.postMessage(data);"
     "const storage={getItem:k=>Object.prototype.hasOwnProperty.call(data,k)?data[k]:null,setItem(k,v){data[String(k)]=String(v);sync();},removeItem(k){delete data[k];sync();},clear(){Object.keys(data).forEach(k=>delete data[k]);sync();},key:i=>Object.keys(data)[i]??null,get length(){return Object.keys(data).length;}};"
     "try{Object.defineProperty(window,'localStorage',{value:storage,configurable:true});}catch(e){}"
     "}"
     "const version=%@;window.__quintaculatorNativeVersion=version.version;const nativeFetch=window.fetch.bind(window);"
     "window.fetch=function(input,init){let url;try{url=new URL(typeof input==='string'?input:input.url||input.href,location.href);}catch(e){return nativeFetch(input,init);}"
     "if(url.protocol==='file:'&&url.pathname.endsWith('/version.json'))return Promise.resolve(new Response(JSON.stringify(version),{status:200,headers:{'Content-Type':'application/json'}}));"
     "return nativeFetch(input,init);};"
     "})();", storageJSON, versionJSON];
  [configuration.userContentController addScriptMessageHandler:self name:@"persist"];
  [configuration.userContentController addScriptMessageHandlerWithReply:self contentWorld:WKContentWorld.pageWorld name:@"nativeUpdates"];
  [configuration.userContentController addUserScript:[[WKUserScript alloc] initWithSource:bridge injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES]];
  self.webView = [[WKWebView alloc] initWithFrame:self.view.bounds configuration:configuration];
  self.webView.navigationDelegate = self;
  self.webView.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
  self.webView.opaque = NO;
  self.webView.backgroundColor = UIColor.blackColor;
  self.webView.scrollView.backgroundColor = UIColor.blackColor;
  self.webView.scrollView.contentInsetAdjustmentBehavior = UIScrollViewContentInsetAdjustmentNever;
  self.webView.scrollView.bounces = NO;
  self.webView.scrollView.showsVerticalScrollIndicator = NO;
  self.webView.scrollView.showsHorizontalScrollIndicator = NO;
  self.webView.allowsBackForwardNavigationGestures = NO;
  [self.view addSubview:self.webView];
  [self.webView loadFileURL:[webRoot URLByAppendingPathComponent:@"index.html"] allowingReadAccessToURL:webRoot];
}
- (UIStatusBarStyle)preferredStatusBarStyle { return UIStatusBarStyleLightContent; }
- (BOOL)prefersStatusBarHidden { return NO; }
- (UIInterfaceOrientationMask)supportedInterfaceOrientations { return UIInterfaceOrientationMaskAllButUpsideDown; }
- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
  if (message.frameInfo.isMainFrame && [message.name isEqualToString:@"persist"] && [message.body isKindOfClass:NSDictionary.class]) {
    NSMutableDictionary *clean = [NSMutableDictionary dictionary];
    [(NSDictionary *)message.body enumerateKeysAndObjectsUsingBlock:^(id key, id value, BOOL *stop) {
      if ([key isKindOfClass:NSString.class] && [value isKindOfClass:NSString.class]) clean[key] = value;
    }];
    [NSUserDefaults.standardUserDefaults setObject:clean forKey:@"quintaculator.web.storage"];
  }
}
- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)action decisionHandler:(void (^)(WKNavigationActionPolicy))decisionHandler {
  NSURL *url = action.request.URL;
  NSString *root = [self.updateStore.root.path stringByAppendingString:@"/"];
  BOOL allowed = (url.isFileURL && [url.path hasPrefix:root]) || [url.absoluteString isEqualToString:@"about:blank"];
  decisionHandler(allowed ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}
- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message replyHandler:(void (^)(id, NSString *))replyHandler {
  if (!message.frameInfo.isMainFrame || ![message.name isEqualToString:@"nativeUpdates"] || ![message.body isKindOfClass:NSDictionary.class]) {
    replyHandler(nil, @"Solicitação inválida"); return;
  }
  NSDictionary *body = message.body;
  BOOL apply = [body[@"op"] isEqual:@"apply"];
  if (!apply && ![body[@"op"] isEqual:@"check"]) { replyHandler(nil, @"Operação inválida"); return; }
  BOOL manual = [body[@"manual"] isKindOfClass:NSNumber.class] && [body[@"manual"] boolValue];
  dispatch_async(self.updateQueue, ^{
    NSError *error = nil;
    NSDictionary *result = apply ? [self.updateStore apply:&error] : [self.updateStore check:manual error:&error];
    dispatch_async(dispatch_get_main_queue(), ^{
      if (!result) { replyHandler(nil, error.localizedDescription ?: @"Não foi possível atualizar"); return; }
      replyHandler(result, nil);
      if (apply) dispatch_after(dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_SEC / 5), dispatch_get_main_queue(), ^{ [self loadWeb]; });
    });
  });
}
@end

@interface AppDelegate : UIResponder <UIApplicationDelegate>
@property(nonatomic, strong) UIWindow *window;
@end

@implementation AppDelegate
- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)options {
  self.window = [[UIWindow alloc] initWithFrame:UIScreen.mainScreen.bounds];
  self.window.backgroundColor = UIColor.blackColor;
  self.window.rootViewController = [CalculatorController new];
  [self.window makeKeyAndVisible];
  return YES;
}
@end

int main(int argc, char *argv[]) {
  @autoreleasepool { return UIApplicationMain(argc, argv, nil, NSStringFromClass(AppDelegate.class)); }
}