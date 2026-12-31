import Foundation
import AppKit
import UserNotifications

struct Question: Decodable {
    let id, title, body: String
    let expires: Int64
}

final class AppDelegate: NSObject, NSApplicationDelegate, UNUserNotificationCenterDelegate {
    private let fm = FileManager.default
    private let dir = FileManager.default.homeDirectoryForCurrentUser
        .appendingPathComponent(".dsh/tools/dsh-approval-queue")
    private let center = UNUserNotificationCenter.current()
    private var lastActivity = Date()
    private var active = [String: Question]()
    private var requesting = false
    private var now: Int64 { Int64(Date().timeIntervalSince1970 * 1000) }
    private func file(_ name: String) -> URL { dir.appendingPathComponent(name) }

    private func log(_ event: String, _ id: String = "-") {
        let url = file("helper.log")
        if let size = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize, size > 524288 {
            try? fm.removeItem(at: file("helper.log.1"))
            try? fm.moveItem(at: url, to: file("helper.log.1"))
        }
        let data = Data("\(ISO8601DateFormatter().string(from: Date())) \(id) \(event)\n".utf8)
        if !fm.fileExists(atPath: url.path) {
            fm.createFile(atPath: url.path, contents: data, attributes: [.posixPermissions: 0o600])
        } else if let handle = try? FileHandle(forWritingTo: url) {
            defer { try? handle.close() }
            _ = try? handle.seekToEnd()
            try? handle.write(contentsOf: data)
        }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        try? fm.createDirectory(at: dir, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        center.delegate = self
        center.setNotificationCategories([UNNotificationCategory(
            identifier: "approval-buttons",
            actions: [
                UNNotificationAction(identifier: "allow", title: "允许一次", options: [.authenticationRequired]),
                UNNotificationAction(identifier: "deny", title: "拒绝", options: [.destructive]),
            ], intentIdentifiers: [], options: [.customDismissAction])])
        log("started")
        checkSettings(nil)
        // Reconcile notifications left behind by a host or helper restart.
        center.getDeliveredNotifications { notes in
            let ids = notes.map { $0.request.identifier }
            DispatchQueue.main.async {
                for id in ids where UUID(uuidString: id) != nil && self.active[id] == nil {
                    self.remove(id)
                }
            }
        }
        scan()
        let timer = Timer(timeInterval: 0.25, repeats: true) { [weak self] _ in self?.scan() }
        RunLoop.main.add(timer, forMode: .common)
    }

    private func checkSettings(_ question: Question?) {
        center.getNotificationSettings { settings in
            DispatchQueue.main.async {
                let auth = settings.authorizationStatus
                let alerts = settings.alertSetting
                let status: [String: Any] = ["authorized": auth.rawValue, "alert": alerts.rawValue,
                                            "style": settings.alertStyle.rawValue, "ts": self.now]
                try? JSONSerialization.data(withJSONObject: status).write(to: self.file("status.json"), options: .atomic)
                if auth == .notDetermined && !self.requesting {
                    self.requesting = true
                    self.center.requestAuthorization(options: [.alert, .sound]) { _, _ in
                        DispatchQueue.main.async { self.checkSettings(nil) }
                    }
                    NSApp.activate(ignoringOtherApps: true)
                }
                guard let q = question, self.live(q.id) else { return }
                guard auth == .authorized && alerts == .enabled && settings.alertStyle != .none else {
                    self.log("notifications-disabled", q.id)
                    self.finish(q.id, "unavailable")
                    return
                }
                self.post(q)
            }
        }
    }

    private func live(_ id: String) -> Bool {
        guard let q = active[id] else { return false }
        return q.expires > now && fm.fileExists(atPath: file(id + ".pending").path)
    }

    private func remove(_ id: String) {
        active[id] = nil
        center.removePendingNotificationRequests(withIdentifiers: [id])
        center.removeDeliveredNotifications(withIdentifiers: [id])
        try? fm.removeItem(at: file(id + ".pending"))
        log("removed", id)
    }

    private func scan() {
        for id in Array(active.keys) where !live(id) { remove(id) }
        guard let names = try? fm.contentsOfDirectory(atPath: dir.path) else { return }
        for name in names {
            let path = file(name)
            let id = path.deletingPathExtension().lastPathComponent
            guard UUID(uuidString: id) != nil, active[id] == nil else { continue }
            let ext = path.pathExtension
            if ext == "decision" || ext == "tmp" {
                if let date = try? path.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate,
                   Date().timeIntervalSince(date) > 600 { try? fm.removeItem(at: path) }
                continue
            }
            guard ext == "json" || ext == "pending" else { continue }
            guard let data = try? Data(contentsOf: path), let q = try? JSONDecoder().decode(Question.self, from: data),
                  q.id == id, q.expires > now else {
                try? fm.removeItem(at: path)
                remove(id)
                continue
            }
            if ext == "json" {
                do { try fm.moveItem(at: path, to: file(id + ".pending")) }
                catch { continue }
            }
            lastActivity = Date()
            active[id] = q
            if ext == "pending" {
                verify(id, retries: 1)
            } else {
                checkSettings(q)
            }
        }
        if active.isEmpty && Date().timeIntervalSince(lastActivity) > 600 { NSApp.terminate(nil) }
    }

    private func post(_ q: Question) {
        let content = UNMutableNotificationContent()
        content.title = q.title
        content.body = q.body
        content.categoryIdentifier = "approval-buttons"
        let request = UNNotificationRequest(identifier: q.id, content: content, trigger: nil)
        center.add(request) { error in
            DispatchQueue.main.async {
                guard self.live(q.id) else { self.remove(q.id); return }
                if let error {
                    self.log("send-error-\((error as NSError).code)", q.id)
                    self.finish(q.id, "unavailable")
                } else {
                    self.log("accepted", q.id)
                    self.verify(q.id, retries: 4)
                }
            }
        }
    }

    private func verify(_ id: String, retries: Int) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
            guard self.live(id) else { return }
            self.center.getDeliveredNotifications { notes in
                let delivered = notes.contains { $0.request.identifier == id }
                DispatchQueue.main.async {
                    guard self.live(id) else { return }
                    if delivered { self.log("delivered", id) }
                    else if retries > 0 { self.verify(id, retries: retries - 1) }
                    else {
                        self.log("not-delivered", id)
                        self.finish(id, "unavailable")
                    }
                }
            }
        }
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completion: @escaping (UNNotificationPresentationOptions) -> Void) {
        completion([.banner, .list])
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler completion: @escaping () -> Void) {
        let id = response.notification.request.identifier
        let action = response.actionIdentifier
        DispatchQueue.main.async {
            defer { completion() }
            guard UUID(uuidString: id) != nil else { return }
            switch action {
            case "allow": self.finish(id, "allowed-once")
            case "deny": self.finish(id, "rejected")
            case UNNotificationDefaultActionIdentifier: self.finish(id, "open")
            default: self.finish(id, "dismiss")
            }
        }
    }

    private func finish(_ id: String, _ result: String) {
        defer { remove(id) }
        guard live(id) else { log("ignored-expired", id); return }
        let answer: [String: Any] = ["id": id, "decision": result, "ts": now]
        do {
            try JSONSerialization.data(withJSONObject: answer).write(to: file(id + ".decision"), options: .atomic)
            log(result, id)
        } catch { log("write-error", id) }
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let delegate = AppDelegate()
app.delegate = delegate
app.run()
