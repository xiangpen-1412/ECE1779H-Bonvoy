import { containsTopic, topics } from "../search/travel-search.js";

export const POST_TOPIC_VERSION = 1;

const sourceHeading = /^(?:sources?|references?|citations?|credits?|attribution|bibliography|licenses?|licences?|(?:图片|圖片|照片|资料|資料)?(?:来源|來源)|参考资料|參考資料|参考文献|參考文獻|出处|出處|署名|致谢|致謝)(?:\s*[:：—-]\s*.*)?$/iu;
const metadataLine = /^(?:cover (?:photo|image)|wikimedia (?:caption|credit)|(?:photos?|images?|figures?|videos?)(?: (?:caption|credit|source))?|(?:photo|photograph|image|video) (?:by|of)|caption|import(?:ed)? from|(?:synthetic|generated) (?:fixture|seed|guide)|seed(?:ed)? (?:from|by)|图片说明|圖片說明|照片说明|照片說明|封面|图注|圖注|摄影|攝影|图片版权|圖片版權|导入自|導入自)(?:\s*[:：—-]|(?:\b|(?=\p{Script=Han}))\s+\S)/iu;
const declined = /\b(?:no|not|never|without|cannot|elsewhere|off[ -]limits|rather than|instead of|can[’']t|couldn[’']t|didn[’']t|don[’']t|wasn[’']t|weren[’']t|won[’']t|isn[’']t|aren[’']t|missed|prohibited|unavailable)\b|没有|沒有|并非|並非|不见|不見|未见|未見|没能|沒能|未能|没看到|沒看到|没见到|沒見到|看不[见見到]|无缘|無緣|不会|不會|未曾|无法|無法|不能|而非|别处|別處|南[极極]光/u;
const hypothetical = /\b(?:if|unless|might|may (?:be able|return|resume|reopen|open)|could (?:see|watch|catch|view|find|hike|go|support|return|resume|reopen)|(?:applied|proposed|expected) to (?:reopen|resume|open|allow)|(?:plan|proposal) to (?:reopen|resume|open|allow)|subject to (?:approval|review)|hop(?:e|es|ed|ing) to|plan(?:s|ned|ning)? to|wish(?:es|ed)? to|would (?:like|love) to|wish list|wishlist|bucket list|someday|what if|not guaranteed)\b|如果|假如|要是|倘若|希望能|期盼能|计划去|計劃去|计划看|計劃看|打算|想去|想看|或许|或許|也许|也許|说不定|說不定|(?:可能|拟|擬|预计|預計|申请|申請)(?:会|會|重新|恢复|恢復|重开|重開)?(?:开放|開放|恢复|恢復|重开|重開|重启|重啟)|等待(?:审批|審批|审核|審核)/u;
const nonLocalOrDisplay = /\b(?:replicas?|simulations?|simulated|on display|screenings?|documentar(?:y|ies)|stock (?:images?|photos?|footage)|(?:footage|recordings?|videos?|photos?|photographs?|pictures?|images?|paintings?|movies?) (?:of|showing)|(?:shown|displayed|pictured) (?:on|in|at)|(?:on|via) (?:a |the )?(?:screen|television|tv|video|livestream|youtube)|(?:saw|watched|viewed|shown|displayed|seen) (?:it |them )?online|off[ -]site|at (?:a |an )?(?:different|another) (?:site|destination|location))\b|模型|影片|纪录片|紀錄片|影像|视频|視頻|仿制|仿製|屏幕|螢幕|展品|展板|人工模拟|人工模擬|线上看|線上看|照片中|照片里|照片裡|异地|異地|(?:展[示出]|陈列|陳列)[^。]{0,40}(?:照片|图片|圖片|图像|圖像|录像|錄像|录影|錄影)/u;
const financialHike = /\b(?:(?:price|prices|rent|rate|rates|tax|taxes|fare|fares|fee|fees|interest rate|interest rates|wage|wages) (?:(?:are|is|were|was) )?hik(?:e[ds]?|ing)|hik(?:e[ds]?|ing) (?:in |of )?(?:(?:the|our) )?(?:(?:bus|train|transit|ticket|room|hotel|rental) )?(?:prices?|rent|rates?|tax(?:es)?|fares?|fees?|wages?))\b/u;
const knownClosure = /\b(?:hik(?:ing|es?)|(?:hiking |mountain )?trails?|hiking routes?)(?: \p{L}+){0,2} (?:clos(?:ed|ures?)|shut|suspend(?:ed|ing)|prohibited|barred|banned)\b|(?:徒步|远足|遠足)(?:路[线線]|步道|区|區)?(?:已(?:经|經)?|因此|目前)?(?:关闭|關閉|封闭|封閉|禁止|暂停|暫停)/u;
const autumn = /\b(?:autumn|fall foliage|fall colou?rs|turn(?:s|ed|ing)? red|leaf[ -]peeping)\b|秋|[变變转轉]红|[变變转轉]紅|[赏賞]枫|[赏賞]楓/u;

function stripInline(value: string) {
    return value
        .replace(/\x60+[^\x60]*\x60+|\x60+[^\x60]*$/gu, " ")
        .replace(/!?\[[^\[\]\n]*\](?:\((?:[^()\n]|\([^()\n]*\))*\)|\[[^\[\]\n]*\])?/gu, " ")
        .replace(/<[^<>\n]*>/gu, " ")
        .replace(/\b(?:https?:\/\/|www\.|mailto:)[^\s<>()]+|\b(?:[a-z0-9-]+\.)+[a-z]{2,}\/[^\s<>()]*/giu, " ")
        .replace(/#[\p{L}\p{M}\p{N}_-]+/gu, " ")
        .replace(/"[^"\n]*"|“[^”\n]*”|‘[^’\n]*’|「[^」\n]*」|『[^』\n]*』|《[^》\n]*》|«[^»\n]*»/gu, " ")
        .replace(/(^|[\s(])'[^'\n]+'(?=$|[^\p{L}\p{N}])/gu, "$1 ")
        .replace(/[*_~]/gu, "")
        .trim();
}

function plainStatements(value: string) {
    const lines = value.normalize("NFKC")
        .replace(/<!--[\s\S]*?(?:-->|$)/gu, "\n")
        .replace(/<(blockquote|pre|code|figure|a)(?=[\s>])[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/giu, " ")
        .split(/\r?\n/u);
    const retained: string[] = [];
    let fence: string | undefined;
    let quote = false;
    let citations = false;
    for (const line of lines) {
        const blockLine = line.replace(/^[ \t]{0,3}(?:[-+*]|\d+[.)])[ \t]+/u, "");
        const delimiter = /^[ \t]{0,3}(\x60{3,}|~{3,})/u.exec(blockLine)?.[1];
        if (fence) {
            if (delimiter?.[0] === fence[0] && delimiter.length >= fence.length &&
                blockLine.trim().length === delimiter.length) fence = undefined;
            continue;
        }
        if (delimiter) {
            fence = delimiter;
            continue;
        }
        if (/^[ \t]{0,3}>/u.test(blockLine)) {
            quote = true;
            continue;
        }
        if (!line.trim()) {
            quote = false;
            continue;
        }
        if (/^(?: {4}|\t)/u.test(line)) continue;

        const heading = /^[ \t]{0,3}#{1,6}[ \t]+/u.test(line);
        if (quote && !heading) continue;
        quote = false;
        const prose = line.trim().replace(/^(?:#{1,6}[ \t]+|[-+*][ \t]+|\d+[.)][ \t]+)+/u, "");
        if (/^\[[^\]\n]+\]:/u.test(prose)) continue;
        const clean = stripInline(prose);
        if (!clean) continue;
        if (sourceHeading.test(clean)) {
            citations = true;
            continue;
        }
        if (heading) citations = false;
        if (citations || metadataLine.test(clean)) continue;

        retained.push(...(clean.match(/[^.!?;。！？；]+[!?！？]?/gu) ?? [])
            .filter(sentence => !/[?？]$/u.test(sentence))
            .flatMap(sentence => sentence.split(/\b(?:but|however)\b|但是|不过|不過|然而/iu))
            .map(sentence => sentence.toLowerCase().trim())
            .filter(Boolean));
    }
    return retained;
}

type Topic = (typeof topics)[number];

function closed(text: string, topic: Topic) {
    return topic.excludes?.test(text) || (topic.key === "hiking" && knownClosure.test(text));
}

function disqualified(text: string, topic: Topic) {
    return declined.test(text) || hypothetical.test(text) || nonLocalOrDisplay.test(text) ||
        closed(text, topic) || (topic.key === "hiking" && financialHike.test(text));
}

const localClaim = /\b(?:saw|spotted|observed|viewed|appeared|glowed|visible|bloom(?:s|ed|ing)?|hiked|walked|climbs|passes|leads|turn(?:s|ed)? red)\b|看[到见見]|目睹|开花|開花|盛[开開]|亮起|绽放|綻放|通往|[变變转轉][红紅]/u;
const anaphoricMedia = /^(?:it|these|those|this|that|they)\s+(?:(?:is|are|was|were)\s+)?(?:just |only )?(?:an? |the |some )?(?:(?:stock|archival|old|displayed|projected) )?(?:photos?|photographs?|images?|pictures?|videos?|recordings?|footage|exhibits?|displays?)\b|^(?:这些|這些|这|這|它们|它們)(?:只是|都是|是|为|為)?(?:展出的|播放的|网上的|網上的)?(?:照片|图片|圖片|视频|視頻|影像|錄像|录像|展品)/u;

function containsPostTopic(text: string, topic: Topic) {
    return containsTopic(text, topic) || (topic.key === "hiking" &&
        /\b(?:(?:i|we|they|visitors|travell?ers) hiked|hiked (?:along|across|through))\b/u.test(text));
}

function mediaQualifier(text: string, following: string | undefined) {
    return Boolean(following && anaphoricMedia.test(following) && !localClaim.test(text));
}

function affirmative(text: string, topic: Topic) {
    return !disqualified(text, topic) && (topic.key !== "autumn-foliage" || autumn.test(text));
}

export function derivePostTopicKeys(title: string, content: string): string[] {
    const headlines = plainStatements(title);
    const body = plainStatements(content);
    return topics.flatMap(topic => {
        const statements = body.flatMap((text, index) => containsPostTopic(text, topic)
            ? [{ text, media: mediaQualifier(text, body[index + 1]) }] : []);
        if (statements.some(({ text, media }) => !media && affirmative(text, topic))) return [topic.key];
        if (statements.some(({ text, media }) => media || disqualified(text, topic)) ||
            body.some(text => closed(text, topic))) return [];
        return headlines.some((text, index) => containsPostTopic(text, topic) && affirmative(text, topic) &&
            !mediaQualifier(text, headlines[index + 1] ?? body[0])) ? [topic.key] : [];
    }).sort();
}
