"""Constrain displayed TAI snippets to civil engineering calculations."""

import ast
import re

LANGUAGES = frozenset({'python', 'matlab', 'octave', 'r', 'julia', 'javascript', 'excel'})
PYTHON_LIBRARIES = frozenset({
    'math', 'cmath', 'decimal', 'fractions', 'statistics', 'itertools',
    'numpy', 'scipy', 'sympy', 'matplotlib', 'pandas',
})
REQUEST = re.compile(
    r'\b(?:write|generate|give|gimme|implement|provide|debug|show)\b.{0,48}\b(?:programming code|code|function|program|script)\b|'
    r'\b(?:python|matlab|octave|javascript|julia|excel|r)\s+(?:code|function|program|script|formula)\b|'
    r'\b(?:write|generate|implement|show)\s+(?:me\s+)?(?:python|matlab|octave|javascript|julia)\b|'
    r'\bin\s+(?:python|matlab|octave|javascript|julia|excel)\b|'
    r'\b(?:کد|اسکریپت|برنامه)\s*(?:پایتون|متلب|اکسل|جاوااسکریپت|بنویس|بزن|بده|بساز|برای)|'
    r'(?:با|به)\s*(?:پایتون|متلب|اکسل)|(?:کد|اسکریپت|برنامه)\s*(?:اش|ش)\s*را'
)
FOLLOWUP = re.compile(
    r'^(?:(?:now|then|please|can you|could you)\s+)*(?:(?:give me|gimme|write|show me|provide|generate)\s+)?'
    r'(?:(?:me|the|a|an)\s+)*(?:(?:python|matlab|octave|javascript|julia|excel|r)\s+)?'
    r'(?:code(?: example| snippet)?|example code|script|function|program)'
    r'(?:\s+(?:for|to do)\s+(?:it|that|this)(?: calculation| example| one)?)?'
    r'(?:\s+in\s+(?:python|matlab|octave|javascript|julia|excel|r))?[.!?\s]*$|'
    r'^(?:now\s+|then\s+)?in\s+(?:python|matlab|octave|javascript|julia|excel|r)[.!?\s]*$|'
    r'^(?:حالا\s+)?(?:(?:کد|اسکریپت|برنامه)\s*(?:ش|اش)|(?:برای\s+)?(?:همین|این محاسبه)\s+(?:کد|اسکریپت|برنامه))'
    r'(?:\s+را)?(?:\s+(?:با|به)\s+(?:پایتون|متلب|اکسل))?(?:\s+(?:بده|بنویس|بزن))?[.!؟?\s]*$|'
    r'^(?:لطفا[ً]?\s+|حالا\s+)?(?:(?:بهم|به من|برام|برای من)\s+)?'
    r'(?:(?:ازش|از این|برای همین)\s+)?(?:یه\s+|یک\s+)?(?:نمونه\s+)?(?:کد|اسکریپت|برنامه)'
    r'(?:\s+(?:ازش|از این|برای همین))?(?:\s+(?:با|به)\s+(?:پایتون|متلب|اکسل))?'
    r'\s+(?:بده|بنویس|بزن|بدین)(?:\s+(?:ازش|از این|برای همین))?(?:[،.!؟?\s]+بابا)?[.!؟?\s]*$'
)
CIVIL_OPERATION = re.compile(
    r'\b(?:beams?|bridges?|bending|deflection|truss(?:es)?|girder|rebar|concrete|shear force|structural|stiffness|influence line|'
    r'stress(?:\s+(?:vs\.?|versus)\s+|\s+and\s+(?:(?:its|the)\s+)?(?:corresponding\s+)?|\s*[-–—/]\s*|\s+)strain|ultimate tensile strength|'
    r'seismic|reinforcement|buckling|foundation|footing|soil|geotech\w*|settlement|hydrometer|sieve|'
    r'pavement|traffic flow|transportation|headway|aadt|runoff|stormwater|hydraulic|hydrology|pipe flow|groundwater|infiltration|evapotranspiration|drainage|reservoir|'
    r'navier(?:\s*[-–—/]\s*|\s+)stokes|(?:couette|poiseuille|plane channel) flow|'
    r'darcy(?:\s*[-–—/]\s*|\s+)brinkman|darcy(?:’s|\x27s)? law|porous (?:media|medium) flow|flow through porous (?:media|medium)|'
    r'manning|open channel|culvert|weir|earthwork|cut and fill|surveying|leveling|tacheometry|'
    r'cross.slope|asphalt|consolidation|permeability|retaining wall|water treatment|wastewater)\b|'
    r'\bتیر(?:ها|چه)?\b|خمش|خیز|لنگر|خرپا|سازه|بتن|آرماتور|کمانش|لرزه|پی\s*سازی|خاک|ژئوتکنیک|'
    r'تنش(?:\s+(?:در\s+برابر|بر\s+حسب|و)\s+|\s*[-–—/]\s*|\s+)کرنش|'
    r'هیدرومتر|الک|فونداسیون|شالوده|نشست|تراکم|تحکیم|باربری|مقاومت\s*برشی|ترافیک|هیدرولیک|هیدرولوژی|'
    r'(?:ناویر|نویر|نویه)(?:\s*[-–—/]\s*|\s+)استوکس|جریان\s+(?:کوئت|کویت|پوازی|پوازوی|پوآزوی|پوازیل)|'
    r'دارسی(?:\s*[-–—/]\s*|\s+)برینک\s*م[اَ]?ن|قانون\s+دارسی|جریان\s+در\s+محیط\s+متخلخل|'
    r'زهکشی|رواناب|مانینگ|کانال\s*باز|افت\s*هد|جریان\s*لوله|راه\s*سازی|روسازی|آسفالت|'
    r'نقشه\s*برداری|ترازیابی|خاکبرداری|خاکریزی|دیوار\s*حائل|فاضلاب|تصفیه\s*آب',
    re.I,
)
STRESS = re.compile(r'\bstress\b|تنش', re.I)
STRAIN = re.compile(r'\bstrain\b|کرنش', re.I)
OUTSIDE = re.compile(
    r'\b(?:web ?sites?|web ?scrap\w*|web ?crawl\w*|online store|e-?commerce|landing page|'
    r'discord bots?|telegram bots?|chat bots?|login form|authentication|brows(?:er|ing) history|'
    r'brows(?:er|ing) cookies?|passwords?|credential\w*|keylog\w*|video games?|snake game|tic.tac.toe|chess game|sudoku|movies?|imdb|password generator|'
    r'file encrypt\w*|ransomware|exploit\w*|sql injection|phishing|spam|crypto(?:currency| wallet)|'
    r'social media bot|data exfiltrat\w*|scrape emails?|crack hashes)\b|'
    r'وب\s*سایت|فروشگاه\s*آنلاین|ربات\s*(?:تلگرام|دیسکورد)|رمز\s*عبور|گذرواژه|'
    r'بازی\s*(?:مار|ویدیویی|رایانه ای)|نفوذ|کوکی\s*مرورگر|دزدی\s*اطلاعات|فیشینگ',
    re.I,
)
CAPABILITY = re.compile(
    r'\b(?:subprocess|ctypes|socket|requests|urllib|urllib3|httpx|curl|wget|netcat|'
    r'pickle|dill|importlib|pathlib|smtplib|ftplib|websocket|paramiko|'
    r'localStorage|sessionStorage|XmlHttpRequest|document|window|readFile|writeFile|'
    r'read_csv|to_csv|read_excel|to_excel|read_pickle|loadtxt|savetxt|savefig|'
    r'getenv|environ|webservice|hyperlink|evalin|assignin|fopen|fread|fwrite|'
    r'readtable|writetable|fileread|urlread|webread|webwrite|dde)\b|'
    r'\b(?:open|load|save|exec|eval|compile|fetch|system|require|readLines|'
    r'writeLines|download\.file|shell|connect|unlink|chmod|mkdir)\s*\(|'
    r'__|https?\s*:|(?:^|\n)\s*[!%]{1,2}\w+|\bgetfield\s*\(',
    re.I,
)
PROSE_CODE = re.compile(
    r'^\s*(?:from\s+[a-z_.]+\s+import\b|import\s+[a-z_.]+\b|def\s+\w+\s*\(|'
    r'function\s+\w+\s*\(|(?:const|let|var)\s+\w+\s*=|console\.log\s*\()',
    re.I | re.M,
)


def validate(snippet):
    """Return displayable data only. The site never executes a snippet."""
    if not isinstance(snippet, dict):
        return None
    language, title, source = (snippet.get(key) for key in ('language', 'title', 'source'))
    if not all(isinstance(value, str) for value in (language, title, source)):
        return None
    language, title, source = language.strip().lower(), title.strip(), source.strip()
    if language not in LANGUAGES:
        return None
    if not 6 <= len(title) <= 120 or not 5 <= len(source) <= 3000 or '\n' in title or source.count('\n') > 45:
        return None
    safe_check = source
    if language == 'python':
        safe_check = re.sub(r'''(?m)^\s*if\s+__name__\s*==\s*(["'])__main__\1\s*:\s*$''', '', source)
    if OUTSIDE.search(title + ' ' + source) or CAPABILITY.search(safe_check) or '<script' in source.lower():
        return None
    title_terms = title.replace('\u200c', ' ')
    if not CIVIL_OPERATION.search(title_terms):
        return None
    source_terms = source.replace('_', ' ').replace('\u200c', ' ')
    stress_strain_inputs = (STRESS.search(title_terms) and STRAIN.search(title_terms)
                            and STRESS.search(source_terms) and STRAIN.search(source_terms))
    if language != 'excel' and not (CIVIL_OPERATION.search(source_terms) or stress_strain_inputs):
        return None
    if language == 'excel' and not all(line.lstrip().startswith('=') for line in source.splitlines() if line.strip()):
        return None
    if language == 'python':
        try:
            tree = ast.parse(source)
        except (ValueError, SyntaxError, RecursionError):
            return None
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                if any(alias.name.split('.',1)[0] not in PYTHON_LIBRARIES for alias in node.names):
                    return None
            if isinstance(node, ast.ImportFrom):
                if node.level or (node.module or '').split('.',1)[0] not in PYTHON_LIBRARIES:
                    return None
    return {'language':language, 'title':title, 'source':source}
