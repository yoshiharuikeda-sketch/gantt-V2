import Foundation
import CoreFoundation

enum ShortcutError: LocalizedError {
    case invalidFile, invalidOrigin

    var errorDescription: String? {
        switch self {
        case .invalidFile: return "有効な .ppmp ファイルを選択してください。"
        case .invalidOrigin: return "Gantt V2 の接続先が正しく設定されていません。"
        }
    }
}

func validatedOrigin(_ value: String) throws -> URL {
    guard var components = URLComponents(string: value),
          let scheme = components.scheme?.lowercased(), let host = components.host, !host.isEmpty,
          components.user == nil, components.password == nil,
          components.query == nil, components.fragment == nil,
          components.path == "" || components.path == "/",
          scheme == "https" || (scheme == "http" && host.lowercased() == "localhost") else {
        throw ShortcutError.invalidOrigin
    }
    components.path = ""
    guard let url = components.url else { throw ShortcutError.invalidOrigin }
    return url
}

func projectURL(file: URL, origin: URL) throws -> URL {
    guard file.isFileURL, ["ppmp", "gantt"].contains(file.pathExtension.lowercased()),
          (try file.resourceValues(forKeys: [.isRegularFileKey])).isRegularFile == true else {
        throw ShortcutError.invalidFile
    }
    let handle = try FileHandle(forReadingFrom: file)
    defer { try? handle.close() }
    let data = try handle.read(upToCount: 4097) ?? Data()
    guard data.count <= 4096, String(data: data, encoding: .utf8) != nil,
          let object = try JSONSerialization.jsonObject(with: data) as? [String: Any],
          object["format"] as? String == "gantt",
          let version = object["version"] as? NSNumber,
          CFGetTypeID(version) != CFBooleanGetTypeID(), version.doubleValue == 1,
          let id = object["projectId"] as? String,
          id.range(of: #"\A[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}\z"#,
                   options: .regularExpression) != nil else {
        throw ShortcutError.invalidFile
    }
    return origin.appendingPathComponent("projects").appendingPathComponent(id)
}
