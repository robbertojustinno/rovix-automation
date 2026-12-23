window.ROVIX_HUB_CONFIG = {
  "APP_NAME": "Rovix Hub",
  "APP_VERSION": "1.0.0",
  "API_BASE_URL": "https://tag-1-xfzk.onrender.com",
  "TAG_ADMIN_URL": "https://tagcheck.com.br/",
  "STORAGE_KEYS": {
    "authToken": "tagcheck_admin_auth_token",
    "authUser": "tagcheck_admin_auth_user"
  },
  "ENDPOINTS": {
    "login": "/auth/login",
    "health": "/health"
  },
  "SYSTEMS": [
    {
      "id": "social-agent",
      "group": "Social Agent",
      "items": [
        {
          "name": "ROVIX Social Agent",
          "image": "/images/products/rovix-social-agent-showcase.svg",
          "description": "Conteúdo institucional da ROVIX no Instagram, da criação à publicação.",
          "status": "PRODUÇÃO",
          "type": "Instagram · ROVIX Automation",
          "links": [
            {
              "label": "Abrir ROVIX Social Agent",
              "url": "/mediaagente/"
            }
          ]
        },
        {
          "name": "ORPHEUS Social Agent",
          "image": "/images/products/orpheus-social-agent-20261005.webp",
          "description": "Conteúdo do universo CIPHER para o perfil @protocolorpheus.",
          "status": "PRODUÇÃO",
          "type": "Instagram · CIPHER / ORPHEUS",
          "links": [
            {
              "label": "Abrir ORPHEUS Social Agent",
              "url": "/orpheus-social-agent/"
            }
          ]
        },
        {
          "name": "ROVIX LinkedIn Agent",
          "image": "/images/hub/linkedin-agent-20261005.webp",
          "description": "Criação, prévias, aprovação e agendamento de publicações profissionais.",
          "status": "PRODUÇÃO",
          "type": "LinkedIn · ROVIX",
          "links": [
            {
              "label": "Abrir LinkedIn Agent",
              "url": "/linkedinsocialagent/"
            }
          ]
        },
        {
          "name": "Verdade Ativa · Palavra de Cada Dia",
          "image": "/images/products/rovix-social-agent-showcase.svg",
          "description": "Roteiros, vídeos e calendário do canal cristão no TikTok.",
          "status": "PRIVADO",
          "type": "TikTok · Verdade Ativa",
          "links": [
            {
              "label": "Abrir painel",
              "url": "/verdade-ativa/index.html"
            }
          ]
        },
        {
          "name": "Depois do Beijo Social Agent",
          "image": "/images/hub/depois-do-beijo-nina.webp",
          "description": "Painel de conteúdo da influenciadora virtual Nina Akiyama.",
          "status": "PRIVADO",
          "type": "Instagram · @depoisdobeijo.nina",
          "links": [
            {
              "label": "Abrir Depois do Beijo",
              "url": "/ninaakiyama.html"
            }
          ]
        }
      ]
    },
    {
      "id": "nomad",
      "group": "NOMAD",
      "icon": "🖥️",
      "items": [
        {
          "name": "Painel NOMAD e Mapas",
          "description": "Command Center do servidor. Abra o gerenciador de mapas no painel para acessar o material offline.",
          "status": "ACESSO PROTEGIDO",
          "type": "Painel · Mapas offline",
          "links": [
            {
              "label": "Abrir painel e mapas",
              "url": "https://nomad.tagcheck.com.br/"
            },
            {
              "label": "Painel via Tailscale",
              "url": "http://100.102.241.3:8080"
            },
            {
              "label": "Painel na rede local",
              "url": "http://192.168.3.134:8080"
            },
            {
              "label": "Painel no Dell",
              "url": "http://127.0.0.1:8080/home"
            }
          ]
        },
        {
          "name": "Desktop remoto",
          "description": "Abra o desktop do Dell no navegador. No cliente de Área de Trabalho Remota, use 100.102.241.3:3389 pelo Tailscale.",
          "status": "ACESSO PROTEGIDO",
          "type": "noVNC · RDP",
          "links": [
            {
              "label": "Abrir Desktop remoto",
              "url": "https://desktop.tagcheck.com.br/vnc.html"
            }
          ]
        },
        {
          "name": "Kolibri",
          "description": "Plataforma de cursos e conteúdo educacional offline.",
          "status": "ACESSO PROTEGIDO",
          "type": "Educação · Conteúdo offline",
          "links": [
            {
              "label": "Abrir Kolibri",
              "url": "https://kolibri.tagcheck.com.br/"
            },
            {
              "label": "Kolibri via Tailscale",
              "url": "http://100.102.241.3:8310"
            },
            {
              "label": "Kolibri no Dell",
              "url": "http://127.0.0.1:8310"
            }
          ]
        },
        {
          "name": "Kiwix e Wikipédia offline",
          "description": "Abra a biblioteca offline do NOMAD, incluindo a Wikipédia em português.",
          "status": "REDE PRIVADA",
          "type": "Biblioteca · Conteúdo offline",
          "links": [
            {
              "label": "Kiwix via Tailscale",
              "url": "http://100.102.241.3:8090"
            },
            {
              "label": "Kiwix no Dell",
              "url": "http://127.0.0.1:8090"
            }
          ]
        },
        {
          "name": "CyberChef",
          "description": "Ferramenta para converter, decodificar e analisar dados.",
          "status": "REDE PRIVADA",
          "type": "Ferramentas · Análise de dados",
          "links": [
            {
              "label": "CyberChef via Tailscale",
              "url": "http://100.102.241.3:8100"
            },
            {
              "label": "CyberChef no Dell",
              "url": "http://127.0.0.1:8100"
            }
          ]
        },
        {
          "name": "Dozzle",
          "description": "Visualize os logs dos contêineres do servidor.",
          "status": "REDE PRIVADA",
          "type": "Administração · Logs",
          "links": [
            {
              "label": "Dozzle via Tailscale",
              "url": "http://100.102.241.3:9999"
            }
          ]
        },
        {
          "name": "Ollama",
          "description": "Endereço da API de modelos locais do NOMAD.",
          "status": "REDE PRIVADA",
          "type": "IA local · API",
          "links": [
            {
              "label": "Abrir endereço da API Ollama",
              "url": "http://100.102.241.3:11434"
            }
          ]
        },
        {
          "name": "Qdrant",
          "description": "Endereço HTTP do banco vetorial do NOMAD.",
          "status": "REDE PRIVADA",
          "type": "Banco vetorial · API",
          "links": [
            {
              "label": "Abrir endereço HTTP do Qdrant",
              "url": "http://100.102.241.3:6333"
            }
          ]
        },
        {
          "name": "Terminal SSH",
          "description": "Conecte o Tailscale e use ssh justino@100.102.241.3 no terminal. O atalho usa o cliente SSH cadastrado no dispositivo.",
          "status": "REDE PRIVADA",
          "type": "Administração · Terminal",
          "links": [
            {
              "label": "Abrir cliente SSH",
              "url": "ssh://justino@100.102.241.3"
            }
          ]
        }
      ]
    },
    {
      "group": "ROVIX",
      "icon": "🚀",
      "items": [
{
  "name": "ROVIX Central de Prioridades",
  "image": "/images/hub/projects-20261005.webp",
  "description": "Planejamento semanal dos projetos ativos, com foco na conclusão e comercialização da TagCheck V2. Prioridades, ações críticas, evidências e histórico com atualização manual.",
  "status": "PRIVADO",
  "type": "Gestão / Prioridades semanais",
  "links": [
    {
      "label": "Abrir Central de Prioridades",
      "url": "https://rovix-prioridades-semanais.norcrj.chatgpt.site"
    }
  ]
},
{
          "name": "ROVIX Mural Digital",
          "image": "/images/hub/screensaver-20261005.webp",
          "description": "Mural online com imagens, PDFs e vídeos MP4, folhas móveis e redimensionáveis, salvamento na nuvem e modo TV. Acesso privado com login.",
          "status": "BETA",
          "type": "Comunicação / Mural e TV",
          "links": [
                    {
                              "label": "Abrir Mural",
                              "url": "https://rovix-mural-digital.norcrj.chatgpt.site"
                    },
                    {
                              "label": "Modo TV",
                              "url": "https://rovix-mural-digital.norcrj.chatgpt.site/?tv=1"
                    }
          ]
},

        {
          "name": "LIA — Assistente pessoal",
          "image": "/images/hub/lia-avatar-aprovado-20261006.jpg",
          "description": "Assistente pessoal com interação por voz, consulta ao Gmail, clima e atalhos para o ecossistema ROVIX.",
          "status": "BETA",
          "type": "IA / Assistente pessoal",
          "links": [
            {
              "label": "Abrir Lia",
              "url": "https://rovixautomation.com.br/LIA"
            }
          ]
        },
        
        
        
        {
          "name": "ROVIX Automation / ROVIX HUB",
          "image": "/images/rovix-hero-20261005.webp",
          "description": "Plataforma central ROVIX e intranet de acesso aos sistemas e projetos.",
          "status": "PRODUÇÃO",
          "type": "Web",
          "links": [
            {
              "label": "Site",
              "url": "https://www.rovixautomation.com.br"
            },
            {
              "label": "GitHub",
              "url": "https://github.com/robbertojustinno/rovix-automation"
            }
          ]
        },
        {
          "name": "ROVIX Drive",
          "image": "/images/hub/drive-20261005.webp",
          "description": "Armazenamento privado administrativo da ROVIX e repositório dos arquivos associados aos produtos.",
          "status": "PREVIEW",
          "type": "Cloud / Privado",
          "links": [
            {
              "label": "Abrir Drive",
              "url": "https://rovix-drive-preview.onrender.com/cloud"
            }
          ]
        },
        {
          "name": "ROVIX Store",
          "image": "/images/products/market-20261005.webp",
          "description": "Catálogo e venda de produtos digitais, softwares e arquivos ROVIX.",
          "status": "PREVIEW",
          "type": "Web / Loja",
          "links": [
            {
              "label": "Produtos",
              "url": "https://rovix-drive-preview.onrender.com/produtos"
            },
            {
              "label": "Minhas compras",
              "url": "https://rovix-drive-preview.onrender.com/minhas-compras"
            }
          ]
        },
        {
          "name": "ROVIX Store Admin",
          "image": "/images/hub/store-admin-20261005.webp",
          "description": "Área administrativa para cadastrar produtos, preços, versões e arquivos associados.",
          "status": "PREVIEW",
          "type": "Admin / Loja",
          "links": [
            {
              "label": "Gerenciar produtos",
              "url": "https://rovix-drive-preview.onrender.com/admin/produtos"
            }
          ]
        },
        {
          "name": "ROVIX Projects",
          "image": "/images/hub/projects-20261005.webp",
          "description": "Central pública para apresentar projetos, ferramentas, versões e downloads liberados.",
          "status": "PREVIEW",
          "type": "Web / Projetos",
          "links": [
            {
              "label": "Projetos",
              "url": "https://rovix-drive-preview.onrender.com/projetos"
            }
          ]
        },
        {
          "name": "ROVIX Setup / System Center",
          "image": "/images/hub/setup-20261005.webp",
          "description": "Ferramenta Windows para instalação, configuração, diagnóstico e manutenção de computadores.",
          "status": "LOCAL",
          "type": "Desktop / Windows",
          "links": []
        },
        {
          "name": "ROVIX Screensaver / Cyber Command Center",
          "image": "/images/hub/screensaver-20261005.webp",
          "description": "Projeto visual e operacional ROVIX para Windows, incluindo screensaver e Cyber Command Center.",
          "status": "LOCAL",
          "type": "Desktop",
          "links": [
            {
              "label": "GitHub",
              "url": "https://github.com/robbertojustinno/Rovix_screensaver"
            }
          ]
        },
        {
          "name": "ROVIX OSINT",
          "image": "/images/hub/osint-20261005.webp",
          "description": "Plataforma ROVIX de inteligência e investigação OSINT.",
          "status": "LOCAL",
          "type": "Web / PWA",
          "links": []
        },
        {
          "name": "ROVIX Guardian",
          "image": "/images/products/guardian-20261005.webp",
          "description": "Plataforma modular ROVIX baseada em Python para ferramentas, plugins e operações internas.",
          "status": "LOCAL",
          "type": "Web / Ferramentas",
          "links": []
        },
        {
          "name": "ROVIX VOTE",
          "image": "/images/hub/vote-aprovado-20261009.webp",
          "description": "Urna corporativa experimental para computador e celular: CPF e código individual, CSV, Zerésima, BU e comprovante. Somente dados fictícios até a homologação; integração portátil futura.",
          "status": "EXPERIMENTAL",
          "type": "Web / Computador e celular",
          "links": [
            {
              "label": "Abrir votação",
              "url": "https://rovix-vote-api.onrender.com/"
            },
            {
              "label": "Administração",
              "url": "https://rovix-vote-api.onrender.com/admin"
            }
          ]
        },
        {
          "name": "ROVIX Market",
          "image": "/images/products/market-20261005.webp",
          "description": "Aplicação ROVIX desenvolvida em React, TypeScript, PWA e Capacitor.",
          "status": "LOCAL",
          "type": "Web / Mobile",
          "links": []
        },
        {
          "name": "ROVIX AI OS",
          "image": "/images/hub/ai-os-20261005.webp",
          "description": "Plataforma experimental ROVIX de inteligência artificial baseada em Python/FastAPI.",
          "status": "DESENVOLVIMENTO",
          "type": "IA / Web",
          "links": []
        },
        {
          "name": "O67 — Opportunity OS",
          "image": "/images/hub/o67-20261005.webp",
          "description": "Radar de vagas remotas e projetos freelance em programação, automação e IA, com filtros de disponibilidade e acompanhamento de candidaturas.",
          "status": "DESENVOLVIMENTO",
          "type": "IA / Opportunity Intelligence",
          "links": [
            {
              "label": "Abrir O67",
              "url": "https://o67-opportunity-os.onrender.com/work"
            }
          ]
        }
      ]
    },
    {
      "group": "RETRO GAMES",
      "icon": "🎮",
      "items": [
        {
          "name": "RETRO GAMES",
          "image": "/images/hub/retro-games-20261005.webp",
          "description": "Central gratuita: Mega Drive, SNES, Atari 2600 e Arcade; carregar ROM própria, controles virtuais e acesso aos jogos ROVIX.",
          "status": "BETA",
          "type": "Jogos / Console e Arcade",
          "links": [
            {
              "label": "Minha biblioteca no Drive",
              "url": "https://rovix-drive-preview.onrender.com/retro/"
            },
            {
              "label": "Seaquest",
              "url": "/seaquest/"
            },
            {
              "label": "Mamono Hunter HD · jogar e salvar",
              "url": "https://mamono-hunter-hd.norcrj.chatgpt.site"
            },
            {
              "label": "Mamono Hunter original",
              "url": "/youko/"
            },
            {
              "label": "Dangerous Dave",
              "url": "/dave/"
            },
            {
              "label": "Jogos casuais",
              "url": "/retrogames/"
            }
          ]
        }
      ]
    },
    {
      "group": "AUTOMAÇÃO INDUSTRIAL",
      "icon": "⚙️",
      "items": [
        {
          "name": "ROVIX Cursos",
          "description": "Quatro trilhas de formação industrial com 20 aulas, exercícios, apostilas e apresentações.",
          "status": "PRODUÇÃO",
          "type": "Formação industrial · Sala interativa",
          "links": [
            {
              "label": "Abrir ROVIX Cursos",
              "url": "/cursos/"
            }
          ]
        },
        {
          "name": "ROVIX UAP",
          "image": "/images/hub/uap-20261005.webp",
          "description": "Universal Automation Protocol — Protocolo de comunicação industrial desenvolvido pela ROVIX para integração entre equipamentos e redes industriais.",
          "status": "DESENVOLVIMENTO",
          "type": "Automação Industrial / Protocolo",
          "links": []
        },
        {
          "name": "UAP Studio",
          "image": "/images/hub/uap-studio-20261005.webp",
          "description": "Software de configuração, diagnóstico e desenvolvimento para o protocolo ROVIX UAP.",
          "status": "DESENVOLVIMENTO",
          "type": "Desktop / Automação Industrial",
          "links": []
        },
        {
          "name": "Balança Urano",
          "image": "/images/hub/balanca-urano-20261005.webp",
          "description": "Projeto Arduino para integração e leitura de balança industrial Urano via comunicação serial.",
          "status": "DESENVOLVIMENTO",
          "type": "Firmware / Automação",
          "links": []
        }
      ]
    },
    {
      "group": "TAGCHECK / GESTÃO INDUSTRIAL",
      "icon": "🏷️",
      "items": [
{
  "name": "TagCheck V2 — Central Comercial",
  "image": "/images/products/tagcheck-20261005.webp",
  "description": "Prontidão do SaaS, planos e preços editáveis, custos e margem, cenários, oportunidades, evidências e decisões. Atualização manual; acesso com o mesmo login e senha do Super Admin do TagCheck.",
  "status": "PRIVADO",
  "type": "Gestão / Comercial SaaS",
  "links": [
    {
      "label": "Abrir Central Comercial",
      "url": "https://tagcheck-central-comercial.norcrj.chatgpt.site"
    }
  ]
},
        {
          "name": "TAGCheck",
          "image": "/images/products/tagcheck-20261005.webp",
          "description": "Sistema ROVIX de identificação, controle e gestão de equipamentos industriais através de tags e QR Code.",
          "status": "PRODUÇÃO",
          "type": "Web / Industrial",
          "links": [
            {
              "label": "Admin",
              "url": "https://tagcheck.com.br/"
            },
            {
              "label": "Viewer",
              "url": "https://tagcheck.com.br/viewer/"
            },
            {
              "label": "GitHub",
              "url": "https://github.com/robbertojustinno/TAG"
            }
          ]
        },
        {
          "name": "TAGCheck Campo",
          "image": "/images/products/tagcheck-20261005.webp",
          "description": "Aplicativo de campo do ecossistema TAGCheck para consulta e operação em dispositivos móveis.",
          "status": "PRODUÇÃO",
          "type": "PWA / Campo",
          "links": [
            {
              "label": "Abrir",
              "url": "https://tagcheck-campo.onrender.com/"
            },
            {
              "label": "GitHub",
              "url": "https://github.com/robbertojustinno/TAGCheck-Campo"
            }
          ]
        },
        {
          "name": "TagCheck — Tagueamento",
          "image": "/images/products/tagcheck-20261005.webp",
          "description": "Página de avaliação para equipamentos e instrumentos vinculados, sugestão de tags e exportação CSV. Dados locais no navegador.",
          "status": "BETA",
          "type": "Tagueamento industrial",
          "links": [
            {
              "label": "Abrir Tagueamento",
              "url": "/tagueamento/"
            }
          ]
        },
        {
          "name": "TAGCheck Fase 2",
          "image": "/images/products/tagcheck-20261005.webp",
          "description": "Nova arquitetura multiempresa do TAGCheck com usuários, empresas, unidades e controle de acesso.",
          "status": "DESENVOLVIMENTO",
          "type": "Web / SaaS",
          "links": [
            {
              "label": "Ver demonstração",
              "url": "/apps/tagcheck/demo/"
            }
          ]
        },
        {
          "name": "TAGCheck Desktop",
          "image": "/images/products/tagcheck-20261005.webp",
          "description": "Cliente desktop do TAGCheck com suporte offline, sincronização e Viewer integrado.",
          "status": "DESENVOLVIMENTO",
          "type": "Desktop / Tauri",
          "links": []
        },
        {
          "name": "ALMOX / ALMOX DVAPRO",
          "image": "/images/hub/almox-20261005.webp",
          "description": "Sistema de controle e gestão de almoxarifado desenvolvido em Python/FastAPI.",
          "status": "LOCAL",
          "type": "Web / Gestão",
          "links": []
        }
      ]
    },
    {
      "group": "APLICATIVOS",
      "icon": "📱",
      "items": [
        {
          "name": "AmigoPet",
          "image": "/images/hub/amigopet-20261005.webp",
          "description": "Plataforma para serviços e gestão de cuidados com animais.",
          "status": "PAUSADO",
          "type": "Web / Mobile",
          "links": [
            {
              "label": "Cliente",
              "url": "https://amigopet-6td8.onrender.com/"
            },
            {
              "label": "Admin",
              "url": "https://amigopet-6td8.onrender.com/admin"
            },
            {
              "label": "Walker",
              "url": "https://amigopet-6td8.onrender.com/passeador"
            },
            {
              "label": "GitHub",
              "url": "https://github.com/robbertojustinno/amigopet_app"
            },
            {
              "label": "GitHub legado",
              "url": "https://github.com/robbertojustinno/amigopet-v8"
            }
          ]
        },
        {
          "name": "Driverbel",
          "image": "/images/hub/driverbel-20261005.webp",
          "description": "Plataforma interna de transporte de funcionários inspirada em serviços de mobilidade.",
          "status": "LOCAL",
          "type": "Web / PWA",
          "links": []
        },
        {
          "name": "PresenteCerto",
          "image": "/images/hub/presentecerto-20261005.webp",
          "description": "Plataforma para criação e compartilhamento de listas e sugestões de presentes.",
          "status": "DESENVOLVIMENTO",
          "type": "Web",
          "links": [
            {
              "label": "Abrir",
              "url": "https://presentecerto.onrender.com"
            }
          ]
        },
        {
          "name": "Bola de Gude",
          "image": "/images/hub/bola-de-gude-20261005.webp",
          "description": "Jogo 3D para Android desenvolvido em Unity.",
          "status": "DESENVOLVIMENTO",
          "type": "Game / Android",
          "links": []
        },
        {
          "name": "Meu Status",
          "image": "/images/hub/meu-status-20261005.webp",
          "description": "Aplicativo mobile desenvolvido em React, Vite e Capacitor.",
          "status": "DESENVOLVIMENTO",
          "type": "Mobile",
          "links": []
        },
        {
          "name": "CrisMaj / Mahjong Bíblico",
          "image": "/images/hub/crismaj-20261005.webp",
          "description": "Jogo inspirado em Mahjong com temática cristã e versão Android.",
          "status": "DESENVOLVIMENTO",
          "type": "Game / Android",
          "links": []
        }
      ]
    },
    {
      "group": "CIPHER",
      "icon": "📖",
      "items": [
        {
          "name": "CIPHER — Protocolo Orpheus",
          "image": "/images/hub/cipher-20261005.webp",
          "description": "Universo editorial CIPHER e primeiro livro da série Protocolo Orpheus.",
          "status": "PRODUÇÃO",
          "type": "Livro / Projeto Editorial",
          "links": []
        },
        {
          "name": "ORPHEUS",
          "image": "/images/hub/orpheus-20261005.webp",
          "description": "Aplicativo companion de CIPHER com terminal, enigmas, missões e conteúdo interativo.",
          "status": "DESENVOLVIMENTO",
          "type": "Desktop / Tauri",
          "links": [
            {
              "label": "GitHub",
              "url": "https://github.com/robbertojustinno/orpheus-cipher"
            }
          ]
        },
      ]
    },
    {
      "group": "LABORATÓRIO",
      "icon": "🧪",
      "items": [
        {
          "name": "COSMOS",
          "image": "/images/products/cosmos-20261005.webp",
          "description": "Projeto experimental desktop baseado em Electron e tecnologias web.",
          "status": "LOCAL",
          "type": "Desktop / Experimental",
          "links": []
        },
        {
          "name": "MATRIX",
          "image": "/images/hub/matrix-20261005.webp",
          "description": "Projeto experimental desenvolvido com protótipos HTML/JavaScript e Python.",
          "status": "DESENVOLVIMENTO",
          "type": "Experimental",
          "links": []
        }
      ]
    }
  ]
};
