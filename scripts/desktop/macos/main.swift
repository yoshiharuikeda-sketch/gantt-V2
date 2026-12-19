import AppKit

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    func application(_ sender: NSApplication, openFiles filenames: [String]) {
        var failed = false
        for filename in filenames {
            do {
                guard let configured = Bundle.main.object(forInfoDictionaryKey: "GanttOrigin") as? String else {
                    throw ShortcutError.invalidOrigin
                }
                let destination = try projectURL(file: URL(fileURLWithPath: filename), origin: validatedOrigin(configured))
                if !NSWorkspace.shared.open(destination) { throw ShortcutError.invalidOrigin }
            } catch {
                failed = true
                let alert = NSAlert()
                alert.messageText = "工程表を開けません"
                alert.informativeText = URL(fileURLWithPath: filename).lastPathComponent + "\n" + error.localizedDescription
                alert.runModal()
            }
        }
        sender.reply(toOpenOrPrint: failed ? .failure : .success)
        sender.terminate(nil)
    }

    func applicationShouldOpenUntitledFile(_ sender: NSApplication) -> Bool { false }

    func applicationDidFinishLaunching(_ notification: Notification) {
        // A document-open event can arrive just after launch; keep the handler available.
    }
}

if CommandLine.arguments.count == 4 && CommandLine.arguments[1] == "--resolve" {
    do {
        let origin = try validatedOrigin(CommandLine.arguments[2])
        print(try projectURL(file: URL(fileURLWithPath: CommandLine.arguments[3]), origin: origin).absoluteString)
    } catch {
        fputs(error.localizedDescription + "\n", stderr)
        exit(1)
    }
} else {
    let app = NSApplication.shared
    let delegate = AppDelegate()
    app.delegate = delegate
    app.setActivationPolicy(.accessory)
    app.run()
}
