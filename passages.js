/*
 * 長文読解の問題データ（オリジナル問題）
 *
 * 追加したいときは、下の形式で配列に要素を足してください。
 *   id         : 他と重ならない英数字
 *   title      : タイトル
 *   format     : "article"（記事）または "email"（Eメール）
 *   header     : Eメールのときだけ { from, to, date, subject }
 *   paragraphs : 段落ごとの英文。{{A}} と書くとそこが空所になります
 *   questions  : 問題。answer は正解の番号（0 から数える）
 *                空所補充の問題には blank: "A" をつけます
 *
 * ※ 単語データ（単語帳）はこのファイルには入れず、スマホのアプリ内に保存されます。
 */
window.PASSAGES = [
  {
    id: "email-cleanup",
    title: "Eメール：ビーチ清掃のボランティア",
    format: "email",
    header: {
      from: "Emily Carter",
      to: "Kenta Mori",
      date: "October 3",
      subject: "Our beach clean-up event"
    },
    paragraphs: [
      "Hi Kenta,",
      "How have you been? Thank you again for showing me around your town when I visited Japan last summer. I still remember the delicious soba we ate at the small restaurant near the river.",
      "I'm writing because I have some exciting news. Our school's environment club is planning a beach clean-up event next month, and I have been chosen as the leader. About forty students have already signed up, which is far more than we expected. However, we have one problem. We don't have enough gloves and trash bags for everyone, and the club has almost no money left this year.",
      "Yesterday, my teacher, Mr. Hughes, suggested that we ask local shops for help. I visited three stores after school, and two of them agreed to give us what we need. The owner of the flower shop even said that she would join the event with her children!",
      "By the way, you told me that your class collects plastic bottles for recycling. I would love to hear how you started that project. Maybe our clubs could share ideas online. If you are interested, could you send me some photos of your activities? I'd like to show them to the other members at our next meeting on Friday.",
      "Write back soon!",
      "Emily"
    ],
    questions: [
      {
        q: "What problem does Emily's club have?",
        choices: [
          "Not enough students want to join the event.",
          "It cannot buy enough things for the event.",
          "The beach is too far away from the school.",
          "Mr. Hughes is too busy to help the club."
        ],
        answer: 1,
        explanation: "第3段落に「We don't have enough gloves and trash bags for everyone, and the club has almost no money left」（全員分の手袋とごみ袋がなく、クラブにはほとんどお金が残っていない）とあります。\n「手袋やごみ袋」を「things for the event」と言いかえた 2 が正解。\n参加者は40人と「予想よりずっと多い」ので 1 は逆の内容です。"
      },
      {
        q: "What happened after Emily visited the stores?",
        choices: [
          "All three stores refused to help the club.",
          "Mr. Hughes decided to pay for the trash bags.",
          "Two of the stores agreed to give the club supplies.",
          "The club changed the date of the event."
        ],
        answer: 2,
        explanation: "第4段落「I visited three stores after school, and two of them agreed to give us what we need.」（3軒の店を訪れ、そのうち2軒が必要なものをくれると同意した）より 3 が正解。\nwhat we need（私たちが必要なもの）＝ supplies（必需品・用品）の言いかえに注意しましょう。"
      },
      {
        q: "What does Emily ask Kenta to do?",
        choices: [
          "Come to the beach clean-up event next month.",
          "Send her some photos of his class's activities.",
          "Start a recycling project at his school.",
          "Tell her the name of the soba restaurant."
        ],
        answer: 1,
        explanation: "第5段落「could you send me some photos of your activities?」（あなたたちの活動の写真を送ってくれない？）と頼んでいるので 2 が正解。\nリサイクル活動はケンタのクラスがすでにしていることなので 3 は誤り。"
      }
    ]
  },
  {
    id: "rooftop-bees",
    title: "Bees on the Rooftops（屋上のミツバチ）",
    format: "article",
    paragraphs: [
      "In many large cities around the world, people have started keeping bees on the roofs of buildings. This activity, known as urban beekeeping, may sound strange at first. After all, cities are full of concrete, cars, and noise. However, many cities actually have a wide variety of flowers in parks, gardens, and along streets. In addition, because farmers often use chemicals to protect their crops, some experts say that city bees can sometimes be healthier than bees in the countryside.",
      "A few years ago, a group of office workers in a Japanese city began keeping bees on the roof of their company's building. At first, their neighbors were worried that the bees would sting people. But the bees were calm, and no one was hurt. Now, the honey is sold at a local shop and used by several restaurants and bakeries nearby. The project has also brought people together. Workers who had never spoken to each other now meet on the roof during their lunch breaks to check on the bees, and local elementary school students visit to learn about nature.",
      "{{A}}, not everyone thinks that urban beekeeping is a good idea. Some scientists warn that if too many honeybees are kept in one area, there may not be enough flowers for wild bees and other insects. Wild insects are important because they help many kinds of plants to produce seeds. For this reason, some cities have started to limit the number of beehives. They are also encouraging people to grow more flowers on their balconies and roofs so that all kinds of insects can find enough food."
    ],
    questions: [
      {
        q: "Why do some experts say that city bees can be healthier?",
        choices: [
          "Cities have fewer cars than they did in the past.",
          "Bees in cities are not affected by noise.",
          "Chemicals are often used on farms in the countryside.",
          "City bees are given special food by beekeepers."
        ],
        answer: 2,
        explanation: "第1段落最後の文「because farmers often use chemicals to protect their crops, some experts say that city bees can sometimes be healthier」（農家が作物を守るために化学薬品をよく使うので、都市のハチの方が健康なこともある）より 3 が正解。\nbecause の後ろが「理由」になっている点がポイントです。"
      },
      {
        q: "What is one result of the project by the office workers?",
        choices: [
          "Some people in the neighborhood were hurt by the bees.",
          "Workers who did not know each other began to talk.",
          "The company opened its own bakery near the building.",
          "Students now take care of the bees every day."
        ],
        answer: 1,
        explanation: "第2段落「Workers who had never spoken to each other now meet on the roof」（一度も話したことがなかった社員同士が、今では屋上で会う）より 2 が正解。\n「no one was hurt（誰もけがをしなかった）」とあるので 1 は誤り。小学生は「自然について学びに来る」だけで、毎日世話をするとは書かれていません。"
      },
      {
        q: "Which of the following words fits best in the blank ( A )?",
        blank: "A",
        choices: ["For example", "However", "As a result", "In addition"],
        answer: 1,
        explanation: "空所の前の段落は都市養蜂の「良い点」、空所の後ろは「not everyone thinks that urban beekeeping is a good idea（誰もが良い考えだと思っているわけではない）」と「問題点」に話が変わります。\n逆の内容をつなぐので However（しかしながら）が正解。\nFor example＝たとえば / As a result＝その結果 / In addition＝さらに"
      },
      {
        q: "What are some cities doing about urban beekeeping?",
        choices: [
          "Asking people to keep honeybees on their balconies.",
          "Stopping people from growing flowers on roofs.",
          "Controlling how many beehives there are.",
          "Moving wild bees from the countryside into the city."
        ],
        answer: 2,
        explanation: "第3段落「some cities have started to limit the number of beehives」（ミツバチの巣箱の数を制限し始めた）より 3 が正解。\nlimit the number of ～ ＝ control how many ～ の言いかえ。ベランダに増やすよう勧めているのは「ハチ」ではなく「花」なので 1 は誤り。"
      }
    ]
  },
  {
    id: "future-libraries",
    title: "Libraries for the Future（これからの図書館）",
    format: "article",
    paragraphs: [
      "For hundreds of years, libraries have been places where people go to borrow books. Today, however, many libraries are changing. As more people read news and stories on their smartphones and tablets, the number of people who borrow paper books has been going down in some areas. To attract more visitors, libraries are now offering new kinds of services.",
      "One popular idea is the \"makerspace.\" This is a room where visitors can use tools such as 3D printers, sewing machines, and computers for editing videos. Using them is free, even though many of these tools are too expensive for most people to buy. At one library in the United States, a high school student used a 3D printer to make a special part for her grandfather's wheelchair. She said that she could never have done it at home.",
      "Some libraries have gone even further. They now lend items like cameras, musical instruments, and even cooking equipment. Librarians say that this helps people try new hobbies without spending a lot of money. {{A}}, it reduces waste, because people do not need to buy things that they will only use a few times.",
      "Of course, books are still an important part of every library. Many librarians believe that the main purpose of a library has not changed: it is to give everyone an equal chance to gain knowledge and have new experiences. In the past, that meant lending books. In the future, it may mean much more."
    ],
    questions: [
      {
        q: "Why are libraries offering new services?",
        choices: [
          "Fewer people borrow paper books in some areas.",
          "Smartphones and tablets are not allowed in libraries.",
          "Libraries no longer have enough space for books.",
          "The government asked libraries to sell more items."
        ],
        answer: 0,
        explanation: "第1段落「the number of people who borrow paper books has been going down in some areas. To attract more visitors, ...」（一部の地域で紙の本を借りる人が減っている。より多くの来館者を集めるために…）より 1 が正解。\nthe number ... has been going down ＝ fewer people の言いかえです。"
      },
      {
        q: "What is true about makerspaces?",
        choices: [
          "Visitors must pay a small fee to use the tools.",
          "They are only for high school students.",
          "Visitors can use expensive tools without paying.",
          "They are rooms where people can buy 3D printers."
        ],
        answer: 2,
        explanation: "第2段落「Using them is free, even though many of these tools are too expensive for most people to buy.」（多くは高すぎてたいていの人には買えない道具なのに、使うのは無料）より 3 が正解。\nfree ＝ without paying の言いかえ。"
      },
      {
        q: "Which of the following words fits best in the blank ( A )?",
        blank: "A",
        choices: ["Instead", "In addition", "For instance", "On the other hand"],
        answer: 1,
        explanation: "空所の前は「新しい趣味をお金をかけずに試せる」という良い点、後ろは「ごみが減る」という別の良い点です。\n良い点をもう1つ付け足しているので In addition（さらに・その上）が正解。\nInstead＝その代わりに / For instance＝たとえば / On the other hand＝一方で"
      },
      {
        q: "What do many librarians believe?",
        choices: [
          "Libraries should stop lending paper books.",
          "The basic purpose of libraries is still the same.",
          "Only young people need new kinds of services.",
          "Libraries will not be needed in the future."
        ],
        answer: 1,
        explanation: "第4段落「Many librarians believe that the main purpose of a library has not changed」（多くの司書は、図書館の主な目的は変わっていないと考えている）より 2 が正解。\nmain purpose ＝ basic purpose、has not changed ＝ is still the same の言いかえです。"
      }
    ]
  }
];
