async function getCurrentUser(){
  const { data } = await db.auth.getSession();
  return data.session?.user || null;
}

// Starter code for code projects (used by index.html and code.html)
var CODE_LANGS = {
  javascript: { name: 'JavaScript',    ext: 'js' },
  python:     { name: 'Python',        ext: 'py' },
  java:       { name: 'Java',          ext: 'java' },
  swift:      { name: 'Swift',         ext: 'swift' },
  vb:         { name: 'Visual Basic',  ext: 'vb' },
  c:          { name: 'C',             ext: 'c' },
  cpp:        { name: 'C++',           ext: 'cpp' },
  csharp:     { name: 'C#',            ext: 'cs' },
  go:         { name: 'Go',            ext: 'go' },
  rust:       { name: 'Rust',          ext: 'rs' },
  php:        { name: 'PHP',           ext: 'php' },
  ruby:       { name: 'Ruby',          ext: 'rb' },
  kotlin:     { name: 'Kotlin',        ext: 'kt' },
  typescript: { name: 'TypeScript',    ext: 'ts' },
  jupyter:    { name: 'Jupyter',       ext: 'ipynb' }
};

var CODE_STARTERS = {
  javascript: '// Tap Run to see the output below.\nfunction fizzbuzz(n) {\n  const out = [];\n  for (let i = 1; i <= n; i++) {\n    if (i % 15 === 0) out.push("FizzBuzz");\n    else if (i % 3 === 0) out.push("Fizz");\n    else if (i % 5 === 0) out.push("Buzz");\n    else out.push(i);\n  }\n  return out;\n}\n\nconsole.log(fizzbuzz(15).join(", "));\n',
  python: 'def greet(name):\n    return "Hello, " + name + "!"\n\nfor n in ["Ada", "Linus"]:\n    print(greet(n))\n',
  java: 'public class Main {\n    public static void main(String[] args) {\n        String[] names = {"Ada", "Linus"};\n        for (String name : names) {\n            System.out.println("Hello, " + name + "!");\n        }\n    }\n}\n',
  swift: 'func greet(_ name: String) -> String {\n    return "Hello, \\(name)!"\n}\n\nfor name in ["Ada", "Linus"] {\n    print(greet(name))\n}\n',
  vb: 'Module Program\n    Sub Main()\n        Dim names() As String = {"Ada", "Linus"}\n        For Each name As String In names\n            Console.WriteLine("Hello, " & name & "!")\n        Next\n    End Sub\nEnd Module\n',
  c: '#include <stdio.h>\n\nint main(void) {\n    const char *names[] = {"Ada", "Linus"};\n    for (int i = 0; i < 2; i++) {\n        printf("Hello, %s!\\n", names[i]);\n    }\n    return 0;\n}\n',
  cpp: '#include <iostream>\n#include <string>\n\nint main() {\n    for (std::string n : {"Ada", "Linus"}) {\n        std::cout << "Hello, " << n << "!" << std::endl;\n    }\n    return 0;\n}\n',
  csharp: 'using System;\n\nclass Program {\n    static void Main() {\n        foreach (var n in new[] { "Ada", "Linus" }) {\n            Console.WriteLine($"Hello, {n}!");\n        }\n    }\n}\n',
  go: 'package main\n\nimport "fmt"\n\nfunc main() {\n    for _, n := range []string{"Ada", "Linus"} {\n        fmt.Printf("Hello, %s!\\n", n)\n    }\n}\n',
  rust: 'fn main() {\n    for n in ["Ada", "Linus"] {\n        println!("Hello, {}!", n);\n    }\n}\n',
  php: '<?php\nforeach (["Ada", "Linus"] as $n) {\n    echo "Hello, $n!\\n";\n}\n',
  ruby: '["Ada", "Linus"].each do |n|\n  puts "Hello, #{n}!"\nend\n',
  kotlin: 'fun main() {\n    for (n in listOf("Ada", "Linus")) {\n        println("Hello, $n!")\n    }\n}\n',
  typescript: 'const names: string[] = ["Ada", "Linus"];\nfor (const n of names) {\n  console.log(`Hello, ${n}!`);\n}\n',
  jupyter: '# %% [markdown]\n# # My notebook\n# Each "# %%" line starts a new cell.\n\n# %%\ntotal = sum(range(1, 11))\nprint(total)\n\n# %%\nsquares = [n * n for n in range(5)]\nsquares\n'
};

async function listProjects(){
  const user = await getCurrentUser();
  if (!user) return [];
  let res = await db
    .from('projects')
    .select('id, name, is_published, subdomain, updated_at, language')
    .order('updated_at', { ascending: false });
  // If the database has not been updated with the language column yet, fall back to the old list
  if (res.error && /language/i.test(res.error.message || '')){
    res = await db
      .from('projects')
      .select('id, name, is_published, subdomain, updated_at')
      .order('updated_at', { ascending: false });
  }
  if (res.error){ console.error(res.error); return []; }
  return res.data || [];
}

async function createProject(name){
  const user = await getCurrentUser();
  if (!user) throw new Error('Not signed in');

  const starterHtml = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(name)}</title>
</head>
<body style="font-family:system-ui;background:#0B3D2E;color:#E8F5EE;padding:2rem">
  <h1>${escapeHtml(name)}</h1>
  <p>Edit me in KUMG Forge.</p>
</body>
</html>`;

  const { data, error } = await db.from('projects').insert({
    owner: user.id,
    name,
    html: starterHtml,
    css: '',
    js: ''
  }).select().single();

  if (error) throw error;
  return data;
}

async function createCodeProject(name, language){
  const user = await getCurrentUser();
  if (!user) throw new Error('Not signed in');
  if (!CODE_LANGS[language]) throw new Error('Pick a language');

  const { data, error } = await db.from('projects').insert({
    owner: user.id,
    name,
    language,
    code: CODE_STARTERS[language] || '',
    html: '',
    css: '',
    js: ''
  }).select().single();

  if (error){
    if (/language|code/i.test(error.message || '')){
      throw new Error('Code projects are not switched on yet. Run the new SQL in Supabase first.');
    }
    throw error;
  }
  return data;
}

async function deleteProject(id){
  const { error } = await db.from('projects').delete().eq('id', id);
  if (error) throw error;
}

async function getProject(id){
  const { data, error } = await db
    .from('projects')
    .select('*')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data;
}

async function updateProject(id, patch){
  const { error } = await db.from('projects').update(patch).eq('id', id);
  if (error) throw error;
}

function timeAgo(iso){
  const s = Math.floor((Date.now() - new Date(iso).getTime())/1000);
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s/60) + 'm ago';
  if (s < 86400) return Math.floor(s/3600) + 'h ago';
  return Math.floor(s/86400) + 'd ago';
}

function escapeHtml(str){
  return String(str).replace(/[&<>"']/g, c => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[c]));
}
