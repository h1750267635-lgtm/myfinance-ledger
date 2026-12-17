#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(ReceiptStore, NSObject)
RCT_EXTERN_METHOD(saveImage:(NSString *)base64 prefix:(NSString *)prefix resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(copyImage:(NSString *)uri prefix:(NSString *)prefix resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(deleteImage:(NSString *)uri resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
@end
