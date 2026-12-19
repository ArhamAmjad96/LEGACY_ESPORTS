import next from 'eslint-config-next/core-web-vitals'
import ts from 'typescript-eslint'
export default [...next,...ts.configs.recommended,{rules:{'@next/next/no-img-element':'off','@next/next/no-html-link-for-pages':'off'}}]
