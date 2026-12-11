/* Modelo de chaves de API embutidas no build (opcional).
   Copie este arquivo para keys.js e preencha. keys.js está no .gitignore: NUNCA publique suas chaves,
   e não distribua o pacote gerado (.wgt/.ipk), porque qualquer um consegue ler as chaves dentro dele.
   Sem keys.js o app funciona normalmente: as chaves podem ser digitadas em Configurações. */
var TL_KEYS = {
  tmdbKey: '',   // themoviedb.org → Configurações → API (chave v3)
  omdbKey: '',   // omdbapi.com/apikey.aspx
  osKey: '',     // opensubtitles.com/consumers → API key
  osUser: '',    // opcional: aumenta a cota de downloads
  osPass: '',    // opcional (fica em texto puro dentro do pacote)
  epgUrl: ''     // guias XMLTV extras (.xml ou .xml.gz), separados por vírgula
};