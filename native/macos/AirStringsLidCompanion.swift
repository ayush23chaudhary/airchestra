import Cocoa
import IOKit
import IOKit.hid
import WebKit

/// Read-only macOS IOKit HID probe for the optional MacBook lid angle sensor.
/// Research reference: https://github.com/samhenrigold/LidAngleSensor (MIT).
/// Never modifies SIP, Gatekeeper, sleep settings, or system state.
/// Reports `sensor-unavailable` honestly when hardware or access is absent.
final class LidAngleHIDReader {
    private var manager: IOHIDManager?
    private var device: IOHIDDevice?
    private var timer: Timer?
    private var onSample: ((Double, Double) -> Void)?

    // Known Apple HID Sensor usage matching published research (VID 0x05AC, PID 0x8104, Sensor/Orientation).
    private static let vendorID = 0x05AC
    private static let productID = 0x8104
    private static let usagePage = 0x0020
    private static let usage = 0x008A

    func probeAvailability() -> (status: String, message: String) {
        let mgr = IOHIDManagerCreate(kCFAllocatorDefault, IOOptionBits(kIOHIDOptionsTypeNone))
        let match: [String: Any] = [
            kIOHIDVendorIDKey as String: Self.vendorID,
            kIOHIDProductIDKey as String: Self.productID,
            kIOHIDDeviceUsagePageKey as String: Self.usagePage,
            kIOHIDDeviceUsageKey as String: Self.usage,
        ]
        IOHIDManagerSetDeviceMatching(mgr, match as CFDictionary)
        let openResult = IOHIDManagerOpen(mgr, IOOptionBits(kIOHIDOptionsTypeNone))
        guard openResult == kIOReturnSuccess else {
            return ("permission-unavailable", "IOHIDManager open returned code \(openResult).")
        }
        defer { IOHIDManagerClose(mgr, IOOptionBits(kIOHIDOptionsTypeNone)) }

        guard let devices = IOHIDManagerCopyDevices(mgr) as? Set<IOHIDDevice>, !devices.isEmpty else {
            return (
                "sensor-unavailable",
                "No compatible MacBook lid angle HID sensor was detected on this machine."
            )
        }
        return ("ready", "Compatible lid angle HID sensor detected.")
    }

    func start(onSample: @escaping (Double, Double) -> Void) -> Bool {
        stop()
        let mgr = IOHIDManagerCreate(kCFAllocatorDefault, IOOptionBits(kIOHIDOptionsTypeNone))
        let match: [String: Any] = [
            kIOHIDVendorIDKey as String: Self.vendorID,
            kIOHIDProductIDKey as String: Self.productID,
            kIOHIDDeviceUsagePageKey as String: Self.usagePage,
            kIOHIDDeviceUsageKey as String: Self.usage,
        ]
        IOHIDManagerSetDeviceMatching(mgr, match as CFDictionary)
        guard IOHIDManagerOpen(mgr, IOOptionBits(kIOHIDOptionsTypeNone)) == kIOReturnSuccess,
              let devices = IOHIDManagerCopyDevices(mgr) as? Set<IOHIDDevice>,
              let target = devices.first else {
            return false
        }

        self.manager = mgr
        self.device = target
        self.onSample = onSample

        // Poll at ~30 Hz using gentle read-only feature report.
        self.timer = Timer.scheduledTimer(withTimeInterval: 1.0 / 30.0, repeats: true) { [weak self] _ in
            self?.readOnce()
        }
        return true
    }

    private func readOnce() {
        guard let device = self.device else { return }
        var report = [UInt8](repeating: 0, count: 8)
        var length: CFIndex = report.count
        let res = IOHIDDeviceGetReport(
            device,
            kIOHIDReportTypeFeature,
            CFIndex(1),
            &report,
            &length
        )
        guard res == kIOReturnSuccess, length >= 3 else { return }

        // Little-endian 16-bit angle value in degrees (reports 0..180°).
        let rawAngle = UInt16(report[1]) | (UInt16(report[2]) << 8)
        let degrees = Double(rawAngle)
        guard degrees >= 0 && degrees <= 180 else { return }
        let tsMs = ProcessInfo.processInfo.systemUptime * 1000.0
        onSample?(degrees, tsMs)
    }

    func stop() {
        timer?.invalidate()
        timer = nil
        if let mgr = manager {
            IOHIDManagerClose(mgr, IOOptionBits(kIOHIDOptionsTypeNone))
        }
        manager = nil
        device = nil
        onSample = nil
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate, WKScriptMessageHandler {
    private var window: NSWindow!
    private var webView: WKWebView!
    private let reader = LidAngleHIDReader()
    private let trustedURL: URL

    override init() {
        // Only loads local AirStrings app (never arbitrary remote origins).
        self.trustedURL = URL(string: "http://127.0.0.1:5173/")!
        super.init()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let controller = WKUserContentController()
        controller.add(self, name: "airstringsLid")

        // Narrowly scoped read-only lid bridge injected strictly for the trusted app.
        let bridgeJS = """
        (function() {
          const listeners = new Set();
          window.__AIRSTRINGS_LID_DISPATCH__ = function(sample) {
            listeners.forEach(fn => fn(sample));
          };
          window.__AIRSTRINGS_LID_BRIDGE__ = {
            getAvailability: function() {
              return new Promise((resolve) => {
                window.__AIRSTRINGS_LID_AVAIL_CB__ = resolve;
                window.webkit.messageHandlers.airstringsLid.postMessage({ action: 'probe' });
              });
            },
            start: function() {
              window.webkit.messageHandlers.airstringsLid.postMessage({ action: 'start' });
              return Promise.resolve();
            },
            stop: function() {
              window.webkit.messageHandlers.airstringsLid.postMessage({ action: 'stop' });
            },
            onSample: function(cb) {
              listeners.add(cb);
              return function() { listeners.delete(cb); };
            }
          };
        })();
        """
        controller.addUserScript(WKUserScript(source: bridgeJS, injectionTime: .atDocumentStart, forMainFrameOnly: true))

        let config = WKWebViewConfiguration()
        config.userContentController = controller
        webView = WKWebView(frame: .zero, configuration: config)
        webView.load(URLRequest(url: trustedURL))

        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1280, height: 800),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "AirStrings Harmonium — macOS Companion"
        window.contentView = webView
        window.center()
        window.makeKeyAndOrderFront(nil)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any],
              let action = body["action"] as? String else { return }

        switch action {
        case "probe":
            let avail = reader.probeAvailability()
            let escapedMsg = avail.message.replacingOccurrences(of: "\"", with: "\\\"")
            let js = "window.__AIRSTRINGS_LID_AVAIL_CB__?.({ status: \"\(avail.status)\", message: \"\(escapedMsg)\" });"
            webView.evaluateJavaScript(js, completionHandler: nil)

        case "start":
            _ = reader.start { [weak self] angle, ts in
                DispatchQueue.main.async {
                    let js = "window.__AIRSTRINGS_LID_DISPATCH__?.({ angleDegrees: \(angle), timestamp: \(ts), synthetic: false });"
                    self?.webView.evaluateJavaScript(js, completionHandler: nil)
                }
            }

        case "stop":
            reader.stop()

        default:
            break
        }
    }

    func applicationWillTerminate(_ notification: Notification) {
        reader.stop()
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.run()
