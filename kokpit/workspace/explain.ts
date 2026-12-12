import { posix } from 'node:path';
import { architectureGroupIdForPath, type ArchitectureGroupId } from '../diagram/architecture';
import { WorkspaceFileCard, type LocalizedText, type WorkspaceFileCard as WorkspaceFileCardType } from './schema';

export interface ExplainFileInput {
    path: string;
    content?: string | null;
    nodeId?: string | null;
    inboundCount?: number | null;
    outboundCount?: number | null;
    testPaths?: string[];
    phaseHeading?: string | null;
    canOpenSource: boolean;
}

interface RolePattern {
    match: RegExp;
    title: LocalizedText;
    summary: LocalizedText;
}

/**
 * Yol ve dosya adı kalıplarından tamamen deterministik, sade Türkçe/İngilizce
 * sorumluluk etiketleri. Hiçbir çalışma zamanı davranışı uydurulmaz; yalnızca
 * açık dosya/dizin adlandırması ve ölçülen kanıtlar özetlenir.
 */
const ROLE_PATTERNS: readonly RolePattern[] = [
    {
        match: /(?:^|\/)(?:.*flags?|.*toggles?|.*feature[-_]?flags?)\.[^/]+$/i,
        title: { tr: 'Özellik bayrağı ve açılış tercihi', en: 'Feature flag and startup preference' },
        summary: {
            tr: 'Hangi görünümün veya özelliğin etkin olacağını belirleyen yapılandırma/bayrak modülü.',
            en: 'Configuration/flag module controlling which view or capability is enabled.',
        },
    },
    {
        match: /(?:^|\/)(?:server|app|main|index)\.(?:m?[jt]sx?|py)$/i,
        title: { tr: 'Uygulama giriş ve sunucu katmanı', en: 'Application entry and server layer' },
        summary: {
            tr: 'İstekleri karşılayan, uç noktaları yönlendiren veya ana çalışma akışını başlatan merkez dosya.',
            en: 'Entry module that handles requests, routes endpoints, or bootstraps the runtime.',
        },
    },
    {
        match: /(?:^|\/).*?(?:auth|login|session|oauth|token|security|guard)[^/]*$/i,
        title: { tr: 'Kimlik doğrulama ve oturum sınırı', en: 'Authentication and session boundary' },
        summary: {
            tr: 'Erişim doğrulaması, oturum yönetimi veya güvenlik kontrollerini üstlenen modül.',
            en: 'Module handling access verification, session state, or security checks.',
        },
    },
    {
        match: /(?:^|\/).*?(?:pay|billing|checkout|stripe|iyzico|subscription)[^/]*$/i,
        title: { tr: 'Ödeme ve abonelik akışı', en: 'Payment and billing flow' },
        summary: {
            tr: 'Ödeme, faturalandırma veya abonelik kontrolleriyle ilgili uygulama modülü.',
            en: 'Module responsible for payment, billing, or subscription handling.',
        },
    },
    {
        match: /(?:^|\/).*?(?:schema|types|model|contract)[^/]*$/i,
        title: { tr: 'Veri sözleşmesi ve doğrulama şeması', en: 'Data contract and validation schema' },
        summary: {
            tr: 'Modüller arasında taşınan verilerin biçimini ve doğrulama kurallarını tanımlar.',
            en: 'Defines the structure and validation rules for data shared across modules.',
        },
    },
    {
        match: /(?:^|\/).*?(?:parser|extract|scan|compile|analyze|compute|check|audit)[^/]*$/i,
        title: { tr: 'Belge / kod analiz ve ayrıştırma motoru', en: 'Document / code analysis and parsing engine' },
        summary: {
            tr: 'Ham dosyaları veya plan belgelerini okuyup yapılandırılmış sonuçlara dönüştürür.',
            en: 'Reads raw files or plan documents and turns them into structured outputs.',
        },
    },
    {
        match: /(?:^|\/).*?(?:cache|store|registry|history|db|repo|storage|persist)[^/]*$/i,
        title: { tr: 'Kalıcı kayıt ve önbellek yönetimi', en: 'Persistence and cache store' },
        summary: {
            tr: 'Kayıtları diskte saklayan, geri okuyan veya tekrarlanan hesaplamaları önbellekleyen katman.',
            en: 'Stores records on disk, reloads state, or caches repeated computations.',
        },
    },
    {
        match: /(?:^|\/).*?(?:route|router|api|endpoint|controller|handler)[^/]*$/i,
        title: { tr: 'API ve istek yönlendirme katmanı', en: 'API and request routing layer' },
        summary: {
            tr: 'Arayüzden veya dış istemcilerden gelen çağrıları ilgili iç servislere bağlar.',
            en: 'Connects UI or external requests to internal backend services.',
        },
    },
    {
        match: /(?:^|\/).*?(?:brief|summary|report|dashboard|overview|workspace)[^/]*$/i,
        title: { tr: 'Özet ve çalışma alanı görünüm mantığı', en: 'Summary and workspace view logic' },
        summary: {
            tr: 'Proje durumunu ve teknik kanıtları okunabilir özetlere derleyen modül.',
            en: 'Assembles project status and technical evidence into readable summaries.',
        },
    },
    {
        match: /(?:^|\/).*?(?:map|graph|diagram|flow|canvas|chart|ui|panel|dialog|modal|view|page|screen|component)[^/]*$/i,
        title: { tr: 'Kullanıcı arayüzü ve görsel bileşen', en: 'User interface and visual component' },
        summary: {
            tr: 'Kullanıcının ekranda gördüğü görsel bileşenleri veya etkileşim akışını çizer.',
            en: 'Renders visual surfaces or interactive controls seen by the user.',
        },
    },
    {
        match: /(?:^|\/).*?(?:service|client|provider|adapter|connector|sync|github|local)[^/]*$/i,
        title: { tr: 'Servis ve kaynak bağlantı katmanı', en: 'Service and source integration layer' },
        summary: {
            tr: 'Yerel dosya sistemi veya harici servislerle veri alışverişini yürütür.',
            en: 'Coordinates data access with the local filesystem or external services.',
        },
    },
    {
        match: /(?:^|\/).*?(?:i18n|locale|label|translate|lang)[^/]*$/i,
        title: { tr: 'Dil ve metin etiket sözlüğü', en: 'Language and label dictionary' },
        summary: {
            tr: 'Arayüzde kullanılan Türkçe/İngilizce metin ve durum etiketlerini tutar.',
            en: 'Holds localized UI copy and status labels.',
        },
    },
];

const GROUP_FALLBACK: Record<ArchitectureGroupId, { title: LocalizedText; summary: LocalizedText }> = {
    interface: {
        title: { tr: 'Arayüz ve kullanıcı ekranı', en: 'Interface and user screen' },
        summary: {
            tr: 'Kullanıcıyla doğrudan etkileşime giren ekran, bileşen veya görünüm dosyası.',
            en: 'Screen, component, or view file that interacts directly with the user.',
        },
    },
    runtime: {
        title: { tr: 'Sunucu ve API çalışma zamanı', en: 'Backend and API runtime' },
        summary: {
            tr: 'Arka uç isteklerini ve servis uç noktalarını yürüten dosya.',
            en: 'File handling backend requests and service endpoints.',
        },
    },
    analysis: {
        title: { tr: 'Analiz ve ölçüm motoru', en: 'Analysis and measurement engine' },
        summary: {
            tr: 'Kod, bağımlılık veya belge verisini analiz edip ölçüm üreten modül.',
            en: 'Module analyzing code, dependency, or document data into measurements.',
        },
    },
    integration: {
        title: { tr: 'Servis ve proje bağlantısı', en: 'Service and project integration' },
        summary: {
            tr: 'Proje kaynakları veya harici servislerle konuşan bağlantı modülü.',
            en: 'Integration module talking to project sources or external services.',
        },
    },
    data: {
        title: { tr: 'Veri modeli ve depolama', en: 'Data model and storage' },
        summary: {
            tr: 'Kalıcı veri yapısını, kayıt deposunu veya şema kurallarını yönetir.',
            en: 'Manages persistent data structures, stores, or schema rules.',
        },
    },
    automation: {
        title: { tr: 'Otomasyon ve iş akışı', en: 'Automation and workflow' },
        summary: {
            tr: 'Tekrarlanan görevleri veya arka plan akışlarını düzenleyen modül.',
            en: 'Module orchestrating recurring tasks or background workflows.',
        },
    },
    delivery: {
        title: { tr: 'Derleme, yapılandırma ve dağıtım', en: 'Build, configuration, and delivery' },
        summary: {
            tr: 'Derleme betikleri, ortam ayarları veya paketleme akışıyla ilgili dosya.',
            en: 'File related to build scripts, environment configuration, or delivery.',
        },
    },
    shared: {
        title: { tr: 'Ortak çekirdek yardımcı modül', en: 'Shared core utility module' },
        summary: {
            tr: 'Birden fazla modül tarafından kullanılabilen ortak yardımcı kod.',
            en: 'Shared helper module available across multiple parts of the project.',
        },
    },
};

function truncate(text: string, maxLen: number): string {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (clean.length <= maxLen) return clean;
    const sliced = clean.slice(0, maxLen - 1);
    const lastSpace = sliced.lastIndexOf(' ');
    return `${(lastSpace > maxLen * 0.55 ? sliced.slice(0, lastSpace) : sliced).trimEnd()}…`;
}

export function extractLeadingDocComment(content: string | null | undefined): string | null {
    if (!content) return null;
    const head = content.slice(0, 3500);
    // Look for a leading JSDoc block near the top of the file (allowing imports above it).
    const jsdoc = /\/\*\*([\s\S]{12,600}?)\*\//.exec(head);
    if (jsdoc?.[1]) {
        const cleaned = jsdoc[1]
            .split(/\r?\n/)
            .map((line) => line.replace(/^\s*\*\s?/, '').trim())
            .filter((line) => line && !line.startsWith('@'))
            .join(' ');
        if (cleaned.length >= 12) return truncate(cleaned, 210);
    }
    // Fallback: contiguous // comment lines at the very top
    const lines = head.split(/\r?\n/).slice(0, 12);
    const slashComments: string[] = [];
    for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) {
            if (slashComments.length > 0) break;
            continue;
        }
        if (trimmed.startsWith('//')) {
            const body = trimmed.replace(/^\/\/\s*/, '').trim();
            if (body && !/^eslint|^@ts-|^prettier/i.test(body)) slashComments.push(body);
        } else {
            break;
        }
    }
    const joined = slashComments.join(' ').trim();
    return joined.length >= 12 ? truncate(joined, 210) : null;
}

export function extractExportedSymbols(content: string | null | undefined): string[] {
    if (!content) return [];
    const symbols = new Set<string>();
    const re = /^\s*export\s+(?:default\s+)?(?:async\s+)?(?:function|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][A-Za-z0-9_$]*)/gm;
    let match: RegExpExecArray | null;
    while ((match = re.exec(content)) !== null) {
        const name = match[1];
        if (name) symbols.add(name);
        if (symbols.size >= 8) break;
    }
    return [...symbols];
}

function buildImpactNote(inboundCount: number | null, outboundCount: number | null): LocalizedText {
    if (inboundCount === null) {
        return {
            tr: 'Bağımlılık etkisi bu revizyonda ölçülmedi (indeks bayat veya yerel checkout yok).',
            en: 'Dependency impact was not measured for this revision (stale index or no local checkout).',
        };
    }
    if (inboundCount >= 5) {
        return {
            tr: `Merkezi dosya: ${inboundCount} başka modül buna doğrudan bağlı (${outboundCount ?? 0} dışa bağımlılık). Buradaki bir hata geniş etki yaratabilir.`,
            en: `Central module: ${inboundCount} other files import it directly (${outboundCount ?? 0} outbound). Changes here have wide blast radius.`,
        };
    }
    if (inboundCount >= 1) {
        return {
            tr: `${inboundCount} başka modül bu dosyayı kullanıyor (${outboundCount ?? 0} dışa bağımlılık).`,
            en: `Used directly by ${inboundCount} other module${inboundCount === 1 ? '' : 's'} (${outboundCount ?? 0} outbound).`,
        };
    }
    return {
        tr: `Giriş veya uç dosya: başka modül bunu doğrudan içe aktarmıyor (${outboundCount ?? 0} dışa bağımlılık).`,
        en: `Entry or leaf file: no other measured module imports it directly (${outboundCount ?? 0} outbound).`,
    };
}

export function explainProjectFile(input: ExplainFileInput): WorkspaceFileCardType {
    const normalizedPath = input.path.replaceAll('\\', '/').replace(/^\/+/, '');
    const base = posix.basename(normalizedPath) || normalizedPath;
    const groupId = architectureGroupIdForPath(normalizedPath);
    const matched = ROLE_PATTERNS.find((pattern) => pattern.match.test(normalizedPath));
    const fallback = GROUP_FALLBACK[groupId];

    const docComment = extractLeadingDocComment(input.content);
    const exportedSymbols = extractExportedSymbols(input.content);
    const lineCount = typeof input.content === 'string'
        ? input.content.split(/\r?\n/).length
        : null;
    const inboundCount = input.inboundCount ?? null;
    const outboundCount = input.outboundCount ?? null;

    const plainTitle = matched ? matched.title : fallback.title;
    const plainSummary: LocalizedText = docComment
        ? {
            tr: docComment,
            en: matched ? matched.summary.en : fallback.summary.en,
        }
        : (matched ? matched.summary : fallback.summary);

    return WorkspaceFileCard.parse({
        path: normalizedPath,
        basename: base,
        groupId,
        nodeId: input.nodeId ?? null,
        plainTitle,
        plainSummary,
        impactNote: buildImpactNote(inboundCount, outboundCount),
        docComment,
        exportedSymbols,
        inboundCount,
        outboundCount,
        testPaths: (input.testPaths ?? []).slice(0, 8),
        phaseHeading: input.phaseHeading ?? null,
        lineCount,
        canOpenSource: input.canOpenSource,
    });
}
