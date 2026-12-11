"""Builds the morning briefing (app/data/news.json) from public news feeds.

Uses only the Python standard library, so it runs free of charge and needs no keys.
A story ranks higher when several feeds report it and when its publisher places it near the top.
"""
import concurrent.futures as cf
import datetime as dt
import email.utils
import html
import json
import pathlib
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET

OUT = pathlib.Path(__file__).resolve().parent.parent / "app" / "data" / "news.json"
NOW = dt.datetime.now(dt.timezone.utc)
MAX_AGE = 26  # hours
WORDS_PER_MINUTE, MINUTES = 200, 5

WOMEN = (r"\bwom[ae]n'?s?\b|\bwsl\b|\bnwsl\b|\buwcl\b|lioness|\bfemales?\b|matildas|\bgirls?\b|\bwnt\b|\buswnt\b|\bher\b|\bshe\b|"
         r"vrouwen|\bdames|red flames|super league|\bhaar\b")
WTA = (r"|\bwta\b|billie jean king|sabalenka|swiatek|świątek|gauff|rybakina|raducanu|pegula|keys\b|paolini|boulter|"
       r"andreeva|zheng|osaka|anisimova|svitolina|bencic|kartal|muchova|vondrousova|serena|venus|mboko|eala|navarro|"
       r"mertens|minnen|bonaventure|clijsters|henin")

# A topic is split into groups, so every interest gets its own places. A group without important news stays empty.
MONEY = (r"market|stock|share[sd]?\b|bond|yield|\bfed\b|\becb\b|central bank|bank of england|interest rate|\brates?\b|"
         r"inflation|\bgdp\b|econom|recession|tariff|investor|invest|earnings|profit|revenue|\bipo\b|merger|takeover|"
         r"acquisition|\bdeal\b|dollar|euro\b|eurozone|sterling|\boil\b|gold\b|bitcoin|crypto|\bs&p\b|nasdaq|\bdow\b|"
         r"ftse|\bdax\b|stoxx|hedge fund|private equity|\bbanks?\b|treasur|debt|budget|jobs report|unemployment")
EUROPE = (r"europe|\beu\b|\becb\b|euro\b|eurozone|german|france|french|paris|ital|spain|spanish|dutch|netherlands|belgi|swiss|"
          r"switzerland|\bdax\b|stoxx|\bcac\b|\buk\b|brit|bank of england|ftse|london|nordic|swed|norw|danish|denmark|poland|brussels")
PERSONAL = r"\bmy (wife|husband|mother|father|son|daughter|brother|sister|parents?)\b|\bi'm \d+|should i\b"
PRO_LEAGUE = (r"jupiler|pro league|club brugge|anderlecht|antwerp|\bgenk\b|\bgent\b|standard\b|union\b|cercle|charleroi|westerlo|"
              r"oh leuven|\bohl\b|mechelen|stvv|sint-truiden|zulte|dender|la louvi|kortrijk|lommel|beveren")
BBC, GUARDIAN = "https://feeds.bbci.co.uk/", "https://www.theguardian.com/"
VOETBALKRANT = ("Voetbalkrant", "https://www.voetbalkrant.com/rss")

TOPICS = [
    {"id": "football", "name": "Men's football", "groups": [
        {"name": "Beerschot", "max": 1, "age": 72, "floor": 0, "include": r"beerschot", "feeds": [
            VOETBALKRANT, ("Sporza", "https://sporza.be/nl/categorie/voetbal.rss.xml"),
            ("HLN", "https://www.hln.be/jupiler-pro-league/rss.xml")]},
        {"name": "Premier League", "max": 2, "feeds": [
            ("BBC Sport", BBC + "sport/football/premier-league/rss.xml"),
            ("The Guardian", GUARDIAN + "football/premierleague/rss")]},
        {"name": "Jupiler Pro League", "max": 2, "include": PRO_LEAGUE, "feeds": [
            ("Sporza", "https://sporza.be/nl/categorie/voetbal/jupiler-pro-league.rss.xml"),
            ("HLN", "https://www.hln.be/jupiler-pro-league/rss.xml"), VOETBALKRANT]},
        {"name": "Champions League", "max": 1, "include": r"champions league", "feeds": [
            ("BBC Sport", BBC + "sport/football/champions-league/rss.xml"),
            ("The Guardian", GUARDIAN + "football/championsleague/rss"),
            ("Sporza", "https://sporza.be/nl/categorie/voetbal.rss.xml")]},
    ], "exclude": WOMEN},
    {"id": "finance", "name": "Finance and markets", "groups": [
        {"name": "United States", "max": 2, "include": MONEY, "feeds": [
            ("CNBC", "https://www.cnbc.com/id/10000664/device/rss/rss.html"),
            ("CNBC", "https://www.cnbc.com/id/15839135/device/rss/rss.html"),
            ("MarketWatch", "https://feeds.content.dowjones.io/public/rss/mw_topstories")]},
        {"name": "Europe", "max": 2, "include": MONEY, "also": EUROPE, "feeds": [
            ("CNBC", "https://www.cnbc.com/id/19794221/device/rss/rss.html"),
            ("BBC News", BBC + "news/business/rss.xml"),
            ("The Guardian", GUARDIAN + "business/rss"),
            ("Euronews", "https://www.euronews.com/rss?level=theme&name=business")]},
        {"name": "Belgium", "max": 2, "feeds": [
            ("De Tijd", "https://www.tijd.be/rss/markten_live.xml"),
            ("De Tijd", "https://www.tijd.be/rss/ondernemen.xml")],
         "include": r"belg|bel ?20|brussel|vlaam|vlaand|wall[oi]|kbc|belfius|\bing\b|ab inbev|ucb|solvay|umicore|bekaert|colruyt|"
                    r"proximus|ageas|argenx|syensqo|\bgbl\b|ackermans|sofina|d'ieteren|elia|engie|lotus|barco|melexis|"
                    r"de wever|meerwaarde|euronext|begroting"},
    ], "exclude": PERSONAL},
    {"id": "ai", "name": "Artificial intelligence", "groups": [
        {"name": "", "max": 4, "feeds": [
            ("The Guardian", GUARDIAN + "technology/artificialintelligenceai/rss"),
            ("The Verge", "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml"),
            ("MIT Technology Review", "https://www.technologyreview.com/topic/artificial-intelligence/feed"),
            ("Ars Technica", "https://feeds.arstechnica.com/arstechnica/technology-lab"),
            ("Tweakers", "https://tweakers.net/feeds/nieuws.xml")],
         "include": r"\bai\b|\ba\.i\.|artificial intelligence|chatbot|chatgpt|openai|anthropic|claude|gemini|deepmind|copilot|"
                    r"\bllms?\b|language model|taalmodel|machine learning|mistral|deepseek|\bgrok\b|\bagi\b"},
    ]},
    {"id": "tennis", "name": "Men's tennis", "groups": [
        {"name": "", "max": 3, "feeds": [
            ("BBC Sport", BBC + "sport/tennis/rss.xml"),
            ("The Guardian", GUARDIAN + "sport/tennis/rss"),
            ("Sporza", "https://sporza.be/nl/categorie/tennis.rss.xml"),
            ("HLN", "https://www.hln.be/tennis/rss.xml")]},
    ], "exclude": WOMEN + WTA},
]
# Voetbalkrant writes its times on a 12-hour clock without saying which half, so only its dates can be trusted.
DATE_ONLY = {"Voetbalkrant"}
# Formats that are not news reports.
SKIP = re.compile(
    r"\blive\b|as it happened|\bquiz\b|podcast|\bletters?\b|\bvideo\b|\bwatch\b|in pictures|gallery|newsletter|crossword|"
    r"fantasy|how to watch|what time|tv channel|betting|predictions?:|rumou?rs?|gossip|\bopinion\b|\bdeals\b|best .* (gifts?|buys?)|"
    r"\blivestream\b|opstelling|line-?ups?\b|team news|voorspel|geruchten|^column|puntenboek|shopping|korting|review:|^the download|^football (daily|weekly)\b| \| ", re.I)
SKIP_URL = re.compile(r"/(live|video|videos|audio|av|commentisfree|gallery|picture|quiz|crosswords|podcasts?)/")
STOP = set("the a an and or of to in on for with at by from as is are was be has have will after over into its his their new "
           "says say said this that but not who what why how more than up out it he they can could would set amid against".split())


def text(node, *names):
    for name in names:
        el = node.find(name)
        if el is not None and (el.text or "").strip():
            return el.text.strip()
    return ""


def clean(value):
    value = re.sub(r"</p>|<br\s*/?>", " ", html.unescape(value), flags=re.I)
    value = html.unescape(re.sub(r"<[^>]+>", "", value))
    return re.sub(r"\s+", " ", value).strip()


def summarise(value):
    """The first one or two sentences of the publisher's own summary, at most about 45 words."""
    first = re.match(r"\s*<p>(.*?)</p>", html.unescape(value), flags=re.S | re.I)
    if first and len(clean(first[1]).split()) >= 6:  # The Guardian puts its standfirst in the first paragraph
        value = first[1]
    value = re.sub(r"\s*(Continue reading|Read more|Read the full story)\b.*$", "", clean(value))
    value = re.sub(r"\s*(\[?…\]?|\[&#8230;\]|\.\.\.)\s*$", "…", value)
    sentences = re.split(r"(?<=[.!?])[\"'”’]?\s+(?=[\"'“‘]?[A-Z0-9])", value)
    out = sentences[0] if sentences else ""
    if len(sentences) > 1 and len(f"{out} {sentences[1]}".split()) <= 45:
        out = f"{out} {sentences[1]}"
    words = out.split()
    out = " ".join(words[:45]).rstrip(",;:") + "…" if len(words) > 45 else out
    return out if not out or out[-1] in ".!?…\"'”’" else out + "."


def published(value):
    value = re.sub(r"\bEST$", "-0500", re.sub(r"\bEDT$", "-0400", value.strip()))
    for parse in (dt.datetime.fromisoformat, email.utils.parsedate_to_datetime):
        try:
            d = parse(value)
        except (ValueError, TypeError):
            continue
        return (d if d.tzinfo else d.replace(tzinfo=dt.timezone.utc)).astimezone(dt.timezone.utc)
    return None


def fetch(source, url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; personal-news-briefing)"})
    with urllib.request.urlopen(req, timeout=25) as r:
        root = ET.fromstring(r.read())
    atom = "{http://www.w3.org/2005/Atom}"
    stories = []
    for pos, item in enumerate(root.iter("item") if root.find("channel") is not None else root.iter(f"{atom}entry")):
        link = text(item, "link")
        if not link:
            el = item.find(f"{atom}link[@rel='alternate']")
            link = el.get("href", "") if el is not None else ""
        when = published(text(item, "pubDate", f"{atom}published", f"{atom}updated"))
        title = clean(text(item, "title", f"{atom}title"))
        if title and when and link.startswith("http"):
            stories.append({
                "title": title,
                "summary": summarise(text(item, "description", f"{atom}summary")),
                "url": re.sub(r"[?#].*$", "", link).replace("http://", "https://", 1),
                "source": source, "feed": url, "published": when, "pos": pos,
            })
    return stories


def keywords(story):
    words = re.findall(r"[a-zà-ÿ0-9][a-zà-ÿ0-9'’&-]+", story["title"].lower())
    return {re.sub(r"['’]s?$", "", w) for w in words} - STOP


def similar(a, b):
    shared = len(a & b)
    return shared >= 3 or (shared >= 2 and shared / max(1, min(len(a), len(b))) >= 0.4)


def choose(group, exclude, stories, taken):
    rx = lambda p: re.compile(p, re.I) if p else None
    include, also, exclude = rx(group.get("include")), rx(group.get("also")), rx(exclude)
    keep = []
    for s in stories:
        both = f"{s['title']} {s['summary']}"
        if not dt.timedelta(minutes=-10) <= NOW - s["published"] <= dt.timedelta(hours=group.get("age", MAX_AGE)):
            continue
        if SKIP.search(s["title"]) or SKIP_URL.search(s["url"]):
            continue
        if (include and not include.search(both)) or (also and not also.search(both)):
            continue
        if exclude and (exclude.search(both) or re.search(r"/wom[ae]ns?-|womens", s["url"])):
            continue
        if "bbc.co.uk/news/" in s["url"] and "/sport/" in s["feed"]:  # politics filed under sport
            continue
        s["kw"] = keywords(s)
        keep.append(s)
    for s in keep:
        others = {o["source"] for o in keep if o["source"] != s["source"] and similar(s["kw"], o["kw"])}
        s["score"] = 3 * len(others) + 3 / (1 + s["pos"] / 5) + (0.5 if s["summary"] else 0)
    chosen = []
    for s in sorted(keep, key=lambda s: -s["score"]):
        if len(chosen) == group["max"]:
            break
        if s["score"] < group.get("floor", 1.2):  # buried deep in one feed: not important enough
            continue
        if any(s["url"] == c["url"] or similar(s["kw"], c["kw"]) for c in taken + chosen):
            continue
        if group["max"] > 2 and sum(c["source"] == s["source"] for c in chosen) == 2:  # no publisher fills a topic
            continue
        chosen.append(s)
    return chosen


def main():
    feeds = {url: name for t in TOPICS for g in t["groups"] for name, url in g["feeds"]}
    found, failed = {}, []
    with cf.ThreadPoolExecutor(8) as pool:
        futures = {pool.submit(fetch, name, url): url for url, name in feeds.items()}
        for f in cf.as_completed(futures):
            url = futures[f]
            try:
                found[url] = f.result()
            except Exception as e:  # one broken feed must not stop the briefing
                failed.append(f"{feeds[url]}: {url}")
                print(f"warning: {url}: {e}", file=sys.stderr)
    if not found:
        sys.exit("No feed could be read. Keeping the previous briefing.")

    taken, topics = [], []
    for t in TOPICS:
        items = []
        for g in t["groups"]:
            stories = [dict(s) for _, url in g["feeds"] for s in found.get(url, [])]
            picked = choose(g, t.get("exclude"), stories, taken)
            taken += picked
            items += [{**s, "tag": g["name"]} for s in picked]
        topics.append({"id": t["id"], "name": t["name"], "items": items})
    # Stay within five minutes by dropping the last story from the longest section.
    while words_total(topics) > WORDS_PER_MINUTE * MINUTES:
        max(topics, key=lambda t: len(t["items"]))["items"].pop()

    for t in topics:
        t["items"] = [{"title": s["title"], "summary": s["summary"], "url": s["url"], "source": s["source"], "tag": s["tag"],
                       "published": s["published"].astimezone(dt.timezone.utc).isoformat().replace("+00:00", "Z"),
                       **({"dateOnly": True} if s["source"] in DATE_ONLY else {})} for s in t["items"]]
    briefing = {"generatedAt": NOW.isoformat(timespec="seconds").replace("+00:00", "Z"), "topics": topics, "failed": sorted(failed)}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(briefing, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{sum(len(t['items']) for t in topics)} stories, {words_total(topics)} words, {len(failed)} feeds failed")


def words_total(topics):
    return sum(len(f"{s['title']} {s['summary']}".split()) for t in topics for s in t["items"])


if __name__ == "__main__":
    main()
