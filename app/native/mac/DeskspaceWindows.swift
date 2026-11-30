// macOS window helper for Deskspace. Written on Windows; build and test it on the Mac with scripts/build-mac.sh.
// Build: swiftc -O -o deskspace-windows DeskspaceWindows.swift -framework AppKit -framework ApplicationServices
//
// Long-running process. Reads one JSON request per line on stdin, writes one JSON response per line on stdout.
// Requests: {"cmd":"status","prompt":bool} | {"cmd":"list","exclude":[pid]} | {"cmd":"state","pid":n,"wid":n}
//           | {"cmd":"minimize"|"restore","pid":n,"wid":n,"startTime":s}
// Only ever sets kAXMinimizedAttribute. Never closes windows, never terminates apps.
import AppKit
import ApplicationServices
import Foundation

// Private but widely used (AltTab, Rectangle): maps an AX window element to its CGWindowID, a stable per-window id.
@_silgen_name("_AXUIElementGetWindow")
func _AXUIElementGetWindow(_ element: AXUIElement, _ wid: UnsafeMutablePointer<CGWindowID>) -> AXError

func attr<T>(_ el: AXUIElement, _ name: String) -> T? {
  var v: CFTypeRef?
  guard AXUIElementCopyAttributeValue(el, name as CFString, &v) == .success else { return nil }
  return v as? T
}

// An app that is busy (for example Finder mid-way through the minimize animation) may not answer at once,
// so allow a second for it and retry once when it reports it couldn't complete.
func windowsOf(pid: pid_t) -> [AXUIElement] {
  let app = AXUIElementCreateApplication(pid)
  _ = AXUIElementSetMessagingTimeout(app, 1.0)
  for attempt in 0..<2 {
    var v: CFTypeRef?
    let err = AXUIElementCopyAttributeValue(app, kAXWindowsAttribute as CFString, &v)
    if err == .success, let list = v as? [AXUIElement] { return list }
    if err != .cannotComplete || attempt == 1 { return [] }
    usleep(150_000)
  }
  return []
}

func wid(of el: AXUIElement) -> CGWindowID? {
  var id: CGWindowID = 0
  return _AXUIElementGetWindow(el, &id) == .success && id != 0 ? id : nil
}

func isStandard(_ el: AXUIElement) -> Bool {
  let role: String? = attr(el, kAXRoleAttribute)
  let sub: String? = attr(el, kAXSubroleAttribute)
  return role == (kAXWindowRole as String) && (sub == nil || sub == (kAXStandardWindowSubrole as String))
}

func reply(_ obj: Any) {
  if let d = try? JSONSerialization.data(withJSONObject: obj), let s = String(data: d, encoding: .utf8) {
    print(s)
    fflush(stdout)
  }
}

func startTime(_ app: NSRunningApplication) -> String {
  return app.launchDate.map { String(Int64($0.timeIntervalSince1970 * 1000)) } ?? "0"
}

func list(exclude: Set<pid_t>) -> [[String: Any]] {
  var out: [[String: Any]] = []
  for app in NSWorkspace.shared.runningApplications where app.activationPolicy == .regular && !exclude.contains(app.processIdentifier) {
    for w in windowsOf(pid: app.processIdentifier) where isStandard(w) {
      guard let id = wid(of: w) else { continue }
      let title: String = attr(w, kAXTitleAttribute) ?? ""
      let minimized: Bool = attr(w, kAXMinimizedAttribute) ?? false
      out.append([
        "id": "\(app.processIdentifier):\(id)", "pid": app.processIdentifier, "wid": id,
        "title": title, "appName": app.localizedName ?? "Unknown app",
        "appKey": app.bundleIdentifier ?? (app.localizedName ?? "unknown"),
        "exePath": app.bundleURL?.path ?? "", "startTime": startTime(app),
        "minimized": minimized, "elevated": false,
      ])
    }
  }
  return out
}

func find(pid: pid_t, wid target: CGWindowID) -> AXUIElement? {
  return windowsOf(pid: pid).first { wid(of: $0) == target }
}

func setMinimized(pid: pid_t, wid target: CGWindowID, startTime st: String, _ want: Bool) -> [String: Any] {
  guard let app = NSRunningApplication(processIdentifier: pid), !app.isTerminated else { return ["ok": false, "reason": "gone"] }
  if startTime(app) != st { return ["ok": false, "reason": "changed"] }
  guard let w = find(pid: pid, wid: target) else { return ["ok": false, "reason": "gone"] }
  if (attr(w, kAXMinimizedAttribute) as Bool?) == want { return ["ok": true, "already": true] }
  let value: CFBoolean = want ? kCFBooleanTrue : kCFBooleanFalse
  let err = AXUIElementSetAttributeValue(w, kAXMinimizedAttribute as CFString, value)
  if err != .success { return ["ok": false, "reason": err == .apiDisabled ? "permission" : "no-response"] }
  // Verify.
  for _ in 0..<20 {
    if (attr(w, kAXMinimizedAttribute) as Bool?) == want { return ["ok": true] }
    usleep(30_000)
  }
  return ["ok": false, "reason": "no-response"]
}

while let line = readLine() {
  guard let data = line.data(using: .utf8),
        let req = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
        let cmd = req["cmd"] as? String else { reply(["error": "bad request"]); continue }
  let rid = req["rid"] ?? 0
  switch cmd {
  case "status":
    let prompt = (req["prompt"] as? Bool) ?? false
    let opts = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: prompt] as CFDictionary
    reply(["rid": rid, "trusted": AXIsProcessTrustedWithOptions(opts)])
  case "list":
    if !AXIsProcessTrusted() { reply(["rid": rid, "error": "permission"]); break }
    let ex = Set(((req["exclude"] as? [Int]) ?? []).map { pid_t($0) })
    reply(["rid": rid, "windows": list(exclude: ex)])
  case "state":
    // One window's current state, used to confirm a minimize or restore actually took effect.
    guard let pid = req["pid"] as? Int, let w = req["wid"] as? Int else { reply(["rid": rid, "exists": false]); break }
    if let el = find(pid: pid_t(pid), wid: CGWindowID(w)) {
      let minimized: Bool = attr(el, kAXMinimizedAttribute) ?? false
      reply(["rid": rid, "exists": true, "minimized": minimized])
    } else {
      reply(["rid": rid, "exists": false])
    }
  case "minimize", "restore":
    guard let pid = req["pid"] as? Int, let w = req["wid"] as? Int, let st = req["startTime"] as? String else { reply(["rid": rid, "ok": false, "reason": "unconfirmed"]); break }
    var r = setMinimized(pid: pid_t(pid), wid: CGWindowID(w), startTime: st, cmd == "minimize")
    r["rid"] = rid
    reply(r)
  default:
    reply(["rid": rid, "error": "unknown command"])
  }
}
