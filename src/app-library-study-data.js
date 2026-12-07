// Generated from pinned FlightGear XML by tools/build-hangar-study.py.
(function(root){
  "use strict";
  root.VZ.libraryStudyData = [
  {
    "name": "Cessna 152 II (1978)",
    "repository": "awall086/c152",
    "commit": "2cd4b722b11ca44652d0fbd8da3958212d792ef3",
    "sha256": "904beed172b4f4d81abc177e56e6c8a2622766eaa1d8645671369a8ed285b988",
    "training": "high-wing",
    "license": "GPL-2.0",
    "authors": [
      "Adrián Fernández Gómez (awall086)",
      "Gilberto Agostinho (gsagostinho)",
      "Wayne Bragg (wlbragg)"
    ],
    "scope": "Углы и оси из модели FlightGear. Полноразмерный самолёт может иметь другие пределы хода.",
    "motions": [
      {
        "id": "door-left",
        "label": "Левая дверь",
        "kind": "access",
        "description": "Сначала поворачиваются ручки. Со второй половины хода створка открывается на 60°.",
        "sourcePath": "Models/c152.xml",
        "acts": [
          {
            "names": [
              "LDoor-int-handle"
            ],
            "pivot": [
              2.14933,
              0.0071015,
              0.4806065
            ],
            "axis": [
              0,
              -0.999627234398,
              -0.027301872657
            ],
            "curve": [
              [
                0.0,
                0.0
              ],
              [
                0.15,
                30.0
              ],
              [
                0.5,
                0.0
              ]
            ],
            "property": "sim/multiplay/generic/float[1]"
          },
          {
            "names": [
              "LDoor-ext-handle-m"
            ],
            "pivot": [
              2.65283,
              0.053918,
              0.512356
            ],
            "axis": [
              0,
              -1.0,
              0
            ],
            "curve": [
              [
                0.0,
                0.0
              ],
              [
                0.25,
                -30.0
              ],
              [
                0.5,
                0.0
              ]
            ],
            "property": "sim/multiplay/generic/float[1]"
          },
          {
            "names": [
              "LDoor-ext",
              "LDoor-ext-handle",
              "LDoor-ext-handle-m",
              "Lwindowlatch",
              "Lwindowlatch_push",
              "Lwindowlatch_f",
              "LDoor-window",
              "Lwindow",
              "Lwindow_int",
              "Door-intL",
              "LDoor-int-handle",
              "LDoor-int-handle2"
            ],
            "pivot": [
              1.78246,
              -0.185166,
              0.5026485
            ],
            "axis": [
              -0.091532306199,
              -0.99480126756,
              -0.044634907674
            ],
            "curve": [
              [
                0.0,
                0.0
              ],
              [
                0.5,
                0.0
              ],
              [
                1.0,
                60.0
              ]
            ],
            "property": "sim/multiplay/generic/float[1]"
          }
        ]
      },
      {
        "id": "door-right",
        "label": "Правая дверь",
        "kind": "access",
        "description": "Ручки отпирают правую дверь, затем створка открывается наружу на 60°.",
        "sourcePath": "Models/c152.xml",
        "acts": [
          {
            "names": [
              "RDoor-int-handle"
            ],
            "pivot": [
              2.14933,
              0.0065775,
              -0.479912
            ],
            "axis": [
              0,
              -1.0,
              0
            ],
            "curve": [
              [
                0.0,
                0.0
              ],
              [
                0.15,
                -30.0
              ],
              [
                0.5,
                0.0
              ]
            ],
            "property": "sim/multiplay/generic/float[0]"
          },
          {
            "names": [
              "RDoor-ext-handle-m"
            ],
            "pivot": [
              2.65283,
              0.053918,
              -0.512356
            ],
            "axis": [
              0,
              -1.0,
              0
            ],
            "curve": [
              [
                0.0,
                0.0
              ],
              [
                0.25,
                30.0
              ],
              [
                0.5,
                0.0
              ]
            ],
            "property": "sim/multiplay/generic/float[0]"
          },
          {
            "names": [
              "RDoor-ext",
              "RDoor-ext-handle",
              "RDoor-ext-handle-m",
              "Rwindowlatch",
              "Rwindowlatch_push",
              "Rwindowlatch_f",
              "RDoor-window",
              "Rwindow",
              "Rwindow_int",
              "Door-intR",
              "RDoor-int-handle",
              "RDoor-int-handle2"
            ],
            "pivot": [
              1.78246,
              -0.185166,
              -0.5026485
            ],
            "axis": [
              -0.091532306199,
              -0.99480126756,
              0.044634907674
            ],
            "curve": [
              [
                0.0,
                0.0
              ],
              [
                0.5,
                0.0
              ],
              [
                1.0,
                -60.0
              ]
            ],
            "property": "sim/multiplay/generic/float[0]"
          }
        ]
      },
      {
        "id": "ailerons",
        "label": "Элероны",
        "kind": "control",
        "description": "Две поверхности поворачиваются в разные стороны. В модели ход вверх и вниз различается.",
        "sourcePath": "Models/c152.xml",
        "acts": [
          {
            "names": [
              "LeftAileron"
            ],
            "pivot": [
              2.8,
              0.671,
              3.4145
            ],
            "axis": [
              -0.136432352513,
              0.043775086368,
              0.9896817443
            ],
            "curve": [
              [
                -1.0,
                14.0
              ],
              [
                0.0,
                0.0
              ],
              [
                1.0,
                -20.0
              ]
            ],
            "property": "surface-positions/left-aileron-pos-norm"
          },
          {
            "names": [
              "RightAileron"
            ],
            "pivot": [
              2.801,
              0.669,
              -3.4145
            ],
            "axis": [
              -0.13715686334,
              0.042314351456,
              -0.989645133621
            ],
            "curve": [
              [
                -1.0,
                20.0
              ],
              [
                0.0,
                0.0
              ],
              [
                1.0,
                -14.0
              ]
            ],
            "property": "surface-positions/right-aileron-pos-norm"
          }
        ]
      },
      {
        "id": "elevator",
        "label": "Руль высоты",
        "kind": "control",
        "description": "Руль высоты поворачивается вместе с триммером вокруг поперечной оси.",
        "sourcePath": "Models/c152.xml",
        "acts": [
          {
            "names": [
              "Elevator",
              "ElevatorTrim"
            ],
            "pivot": [
              6.242,
              -0.083,
              -0.001
            ],
            "axis": [
              0,
              0,
              1.0
            ],
            "curve": [
              [
                -1.0,
                15.0
              ],
              [
                0.0,
                0.0
              ],
              [
                1.0,
                -25.0
              ]
            ],
            "property": "surface-positions/elevator-pos-norm"
          }
        ]
      },
      {
        "id": "rudder",
        "label": "Руль направления",
        "kind": "control",
        "description": "Задняя поверхность киля поворачивается на 25° в каждую сторону.",
        "sourcePath": "Models/c152.xml",
        "acts": [
          {
            "names": [
              "Rudder"
            ],
            "pivot": [
              6.564,
              0.3995,
              0
            ],
            "axis": [
              0.499349249257,
              0.86640078905,
              0
            ],
            "curve": [
              [
                -1.0,
                -25.0
              ],
              [
                0.0,
                0.0
              ],
              [
                1.0,
                25.0
              ]
            ],
            "property": "surface-positions/rudder-pos-norm"
          }
        ]
      }
    ],
    "groups": [
      {
        "id": "shell",
        "label": "Оболочка кабины",
        "description": "Стенки фюзеляжа, двери и остекление вокруг кресел и приборной доски.",
        "names": [
          "Fuselage",
          "cabin",
          "LDoor-ext",
          "RDoor-ext",
          "Door-intL",
          "Door-intR",
          "LDoor-window",
          "RDoor-window",
          "Lwindow",
          "Rwindow",
          "Lwindow_int",
          "Rwindow_int",
          "WindShield",
          "WindShield_int",
          "RearWindows",
          "RearWindows_int"
        ],
        "sourcePath": "Models/c152.ac"
      },
      {
        "id": "panel",
        "label": "Приборная доска",
        "description": "Панели перед креслами образуют основание приборной доски.",
        "names": [
          "panel",
          "paneltop",
          "panelbottom",
          "panelup",
          "panelbottom3",
          "panelbottom4",
          "panelbottom5"
        ],
        "sourcePath": "Models/c152.ac"
      },
      {
        "id": "panel-covers",
        "label": "Накладки приборной доски",
        "description": "Две накладки перед креслами. Осмотрите их через правую дверь и разнесите узлы, чтобы увидеть расположение крепежа.",
        "names": [
          "cover",
          "cover2"
        ],
        "sourcePath": "Models/c152.ac"
      },
      {
        "id": "panel-screws",
        "label": "Винты накладок",
        "description": "По четыре винта в углах каждой накладки. Доступ из кабины через правую дверь.",
        "names": [
          "screw1",
          "screw2",
          "screw3",
          "screw4",
          "screw5",
          "screw6",
          "screw7",
          "screw8"
        ],
        "sourcePath": "Models/c152.ac"
      },
      {
        "id": "seats",
        "label": "Кресла кабины",
        "description": "В основной сетке сиденья объединены в один узел.",
        "names": [
          "pilotseat_left"
        ],
        "sourcePath": "Models/c152.ac"
      },
      {
        "id": "cabin",
        "label": "Обшивка и пол",
        "description": "Внутренняя обшивка и пол ограничивают пространство кабины.",
        "names": [
          "cabin",
          "cabin_floor"
        ],
        "sourcePath": "Models/c152.ac"
      }
    ],
    "documents": [
      {
        "label": "Система координат и анимация FlightGear",
        "url": "https://wiki.flightgear.org/Howto:Animate_models"
      }
    ],
    "sourceAssets": [
      {
        "label": "Движения в FlightGear",
        "path": "assets/models/hangar-study/c152/Models/c152.xml"
      },
      {
        "label": "Авторы модели",
        "path": "assets/models/hangar-study/c152/README.md"
      },
      {
        "label": "Лицензия GPL",
        "path": "assets/models/hangar-study/c152/LICENSE"
      },
      {
        "label": "Каналы управления Cessna",
        "path": "assets/models/hangar-study/c152/c152.xml"
      }
    ]
  },
  {
    "name": "Schleicher ASK 21 / ASK 21 Mi",
    "repository": "MrChillStorm/ASK21",
    "commit": "875ee91491b99e4b4ed5a814199a67c99d1f52fb",
    "sha256": "d1b1552853805955e49effe25cb3341a95e7c8a0c4d9602a7baf2f2bdc593a62",
    "training": "glider",
    "license": "GPL-2.0-or-later",
    "authors": [
      "Heiko Schulz",
      "AJ MacLeod",
      "Detlef Faber",
      "Thomas Polzer",
      "Viktor Radnai",
      "Bea Wolf",
      "Gilberto Agostinho",
      "Herbert Wagner",
      "Patrice Poly",
      "Anders Gidenstam",
      "MrChillStorm"
    ],
    "scope": "Углы и оси из модели FlightGear. Полноразмерный самолёт может иметь другие пределы хода.",
    "motions": [
      {
        "id": "canopy-front",
        "label": "Передний фонарь",
        "kind": "access",
        "description": "Рама со стеклом откидывается вперёд на 50°, освобождая переднее место.",
        "sourcePath": "ASK21_v9/Models/ask21.xml",
        "acts": [
          {
            "names": [
              "canopy.F.frame",
              "canopy.F.glass"
            ],
            "pivot": [
              -3.56113,
              0.82,
              0
            ],
            "axis": [
              0,
              0,
              -1.0
            ],
            "curve": [
              [
                0.0,
                0.0
              ],
              [
                0.2,
                0.0
              ],
              [
                1.0,
                -50.0
              ]
            ],
            "property": "sim/model/door-positions/canopyF/position-norm"
          }
        ]
      },
      {
        "id": "canopy-rear",
        "label": "Задний фонарь",
        "kind": "access",
        "description": "Рама со стеклом откидывается назад на 50°, освобождая заднее место.",
        "sourcePath": "ASK21_v9/Models/ask21.xml",
        "acts": [
          {
            "names": [
              "canopy.R.frame",
              "canopy.R.glass"
            ],
            "pivot": [
              -1.26909,
              1.11,
              0
            ],
            "axis": [
              0,
              0,
              -1.0
            ],
            "curve": [
              [
                0.0,
                0.0
              ],
              [
                0.2,
                0.0
              ],
              [
                1.0,
                50.0
              ]
            ],
            "property": "sim/model/door-positions/canopyB/position-norm"
          }
        ]
      },
      {
        "id": "ailerons",
        "label": "Элероны",
        "kind": "control",
        "description": "Левый и правый элероны отклоняются в противоположные стороны до 24°.",
        "sourcePath": "ASK21_v9/Models/ask21.xml",
        "acts": [
          {
            "names": [
              "aileronL"
            ],
            "pivot": [
              -1.033985,
              1.171625,
              6.553555
            ],
            "axis": [
              -0.115446236711,
              0.077946977339,
              0.990250693084
            ],
            "curve": [
              [
                -1,
                24.0
              ],
              [
                0,
                -0.0
              ],
              [
                1,
                -24.0
              ]
            ],
            "property": "surface-positions/left-aileron-pos-norm"
          },
          {
            "names": [
              "aileronR"
            ],
            "pivot": [
              -1.033985,
              1.171625,
              -6.553555
            ],
            "axis": [
              -0.115446236711,
              0.077946977339,
              -0.990250693084
            ],
            "curve": [
              [
                -1,
                24.0
              ],
              [
                0,
                -0.0
              ],
              [
                1,
                -24.0
              ]
            ],
            "property": "surface-positions/left-aileron-pos-norm"
          }
        ]
      },
      {
        "id": "elevator",
        "label": "Руль высоты",
        "kind": "control",
        "description": "Подвижная часть горизонтального оперения отклоняется на 6° в каждую сторону.",
        "sourcePath": "ASK21_v9/Models/ask21.xml",
        "acts": [
          {
            "names": [
              "elevator"
            ],
            "pivot": [
              3.788,
              2.014,
              0
            ],
            "axis": [
              0,
              0,
              -1.0
            ],
            "curve": [
              [
                -1,
                -6.0
              ],
              [
                0,
                0.0
              ],
              [
                1,
                6.0
              ]
            ],
            "property": "surface-positions/elevator-pos-norm"
          }
        ]
      },
      {
        "id": "rudder",
        "label": "Руль направления",
        "kind": "control",
        "description": "Руль на киле отклоняется на 6° в каждую сторону. Показано движение самой поверхности.",
        "sourcePath": "ASK21_v9/Models/ask21.xml",
        "acts": [
          {
            "names": [
              "rudder"
            ],
            "pivot": [
              3.8348,
              1.33669,
              0
            ],
            "axis": [
              0.041060428703,
              0.99915666499,
              0
            ],
            "curve": [
              [
                -1,
                -6.0
              ],
              [
                0,
                0.0
              ],
              [
                1,
                6.0
              ]
            ],
            "property": "surface-positions/rudder-pos-norm"
          }
        ]
      }
    ],
    "groups": [
      {
        "id": "shell",
        "label": "Оболочка фюзеляжа",
        "description": "Фюзеляжи обеих версий, остекление и створки моторного отсека ASK 21 Mi.",
        "names": [
          "fuselage",
          "fuselage-mi",
          "canopy.F.glass",
          "canopy.R.glass",
          "engdoorL",
          "engdoorR"
        ],
        "sourcePath": "ASK21_v9/Models/ask21.ac"
      },
      {
        "id": "canopy-frames",
        "label": "Рамы фонаря",
        "description": "У каждого из двух мест своя откидная рама.",
        "names": [
          "canopy.F.frame",
          "canopy.R.frame"
        ],
        "sourcePath": "ASK21_v9/Models/ask21.ac"
      },
      {
        "id": "mi-interior",
        "label": "Внутренняя секция ASK 21 Mi",
        "description": "Деталь фюзеляжа моторной версии за кабиной, в районе двигателя.",
        "names": [
          "fuselage-mi.interior"
        ],
        "sourcePath": "ASK21_v9/Models/ask21.ac"
      }
    ],
    "documents": [
      {
        "label": "Система координат и анимация FlightGear",
        "url": "https://wiki.flightgear.org/Howto:Animate_models"
      }
    ],
    "sourceAssets": [
      {
        "label": "Движения в FlightGear",
        "path": "assets/models/hangar-study/ASK21/ASK21_v9/Models/ask21.xml"
      },
      {
        "label": "Авторы модели",
        "path": "assets/models/hangar-study/ASK21/ASK21_v9/README.md"
      },
      {
        "label": "Лицензия GPL",
        "path": "assets/models/hangar-study/ASK21/ASK21_v9/COPYING"
      },
      {
        "label": "Описание этой редакции ASK 21",
        "path": "assets/models/hangar-study/ASK21/README.md"
      }
    ]
  },
  {
    "name": "Piper PA-22 Tri-Pacer",
    "repository": "FGMEMBERS/pa22",
    "commit": "c60a48bed21167e27c927a4e1375d58d9f48926b",
    "sha256": "8308748c69eccffa1b976cf7ff556c45a3c10c21ff98d34eac4a5c6a034eb099",
    "training": "high-wing",
    "license": "GPL-2.0",
    "authors": [
      "Robert Leda (3D), Pawel Luchowski (Nasal)"
    ],
    "scope": "Движения показаны по модели FlightGear. Радиопанель в ней обновлена авторами. Номера деталей зависят от серийного номера самолёта.",
    "motions": [
      {
        "id": "door-right",
        "label": "Правая передняя дверь",
        "kind": "access",
        "description": "Ручка отклоняется, затем дверь со стеклом и внутренней панелью открывается на 60°.",
        "sourcePath": "Models/pa22.xml",
        "acts": [
          {
            "names": [
              "pilot_door_handle"
            ],
            "pivot": [
              0.263,
              0.189,
              0
            ],
            "axis": [
              0,
              0,
              -1.0
            ],
            "curve": [
              [
                0.0,
                0.0
              ],
              [
                0.2,
                20.0
              ],
              [
                0.4,
                0.0
              ],
              [
                1.0,
                0.0
              ]
            ],
            "property": "sim/model/door-positions/pilot_door/position-norm"
          },
          {
            "names": [
              "pilot_door",
              "c_pilot_door_glass",
              "r_pilot_door_glass",
              "cabin_pilot_door",
              "pilot_door_glass",
              "pilot_door_handle",
              "pilot_door_lock",
              "vent_2",
              "vent_frame_2",
              "cabin_vent_2",
              "cabin_vent_frame_2"
            ],
            "pivot": [
              -0.163,
              0.016,
              -0.479
            ],
            "axis": [
              -0.221411404821,
              -0.974987063335,
              0.019422053054
            ],
            "curve": [
              [
                0.0,
                0.0
              ],
              [
                0.1,
                0.0
              ],
              [
                0.2,
                -1.0
              ],
              [
                1.0,
                -60.0
              ]
            ],
            "property": "sim/model/door-positions/pilot_door/position-norm"
          }
        ],
        "document": {
          "label": "Передняя дверь · рис. 13",
          "url": "https://www.univair.com/content/partcatalog/22PM-flipbook/files/basic-html/page55.html"
        }
      },
      {
        "id": "door-left",
        "label": "Левая задняя дверь",
        "kind": "access",
        "description": "Ручка отклоняется, затем створка со стеклом и внутренней панелью открывается на 70°.",
        "sourcePath": "Models/pa22.xml",
        "acts": [
          {
            "names": [
              "pass_door_handle"
            ],
            "pivot": [
              0.93,
              0.195,
              0
            ],
            "axis": [
              0,
              0,
              -1.0
            ],
            "curve": [
              [
                0.0,
                0.0
              ],
              [
                0.2,
                20.0
              ],
              [
                0.4,
                0.0
              ],
              [
                1.0,
                0.0
              ]
            ],
            "property": "sim/model/door-positions/passenger_door/position-norm"
          },
          {
            "names": [
              "pass_door",
              "cabin_pass_door",
              "pass_door_glass",
              "c_pass_door_glass",
              "r_pass_door_glass",
              "pass_door_handle",
              "pass_door_lock",
              "vent_1",
              "vent_frame_1",
              "cabin_vent_1",
              "cabin_vent_frame_1"
            ],
            "pivot": [
              0.576,
              -0.021,
              0.4835
            ],
            "axis": [
              -0.165342408191,
              -0.98398896582,
              -0.066540237443
            ],
            "curve": [
              [
                0.0,
                0.0
              ],
              [
                0.1,
                0.0
              ],
              [
                0.2,
                1.0
              ],
              [
                1.0,
                70.0
              ]
            ],
            "property": "sim/model/door-positions/passenger_door/position-norm"
          }
        ],
        "document": {
          "label": "Задняя дверь · рис. 16",
          "url": "https://www.univair.com/content/partcatalog/22PM-flipbook/files/basic-html/page62.html"
        }
      },
      {
        "id": "baggage-door",
        "label": "Багажный люк",
        "kind": "access",
        "description": "На правом борту за кабиной. Створка с замком открывается на 90°.",
        "sourcePath": "Models/pa22.xml",
        "acts": [
          {
            "names": [
              "baggage_door",
              "baggage_door_lock"
            ],
            "pivot": [
              1.255,
              -0.147,
              -0.4475
            ],
            "axis": [
              -0.280254795758,
              -0.948554693335,
              0.147313418283
            ],
            "curve": [
              [
                0.0,
                0.0
              ],
              [
                1.0,
                -90.0
              ]
            ],
            "property": "sim/model/door-positions/baggage_door/position-norm"
          }
        ],
        "document": {
          "label": "Багажный отсек · рис. 17",
          "url": "https://www.univair.com/content/partcatalog/22PM-flipbook/files/basic-html/page64.html"
        }
      },
      {
        "id": "ailerons",
        "label": "Элероны",
        "kind": "control",
        "description": "Левый и правый элероны отклоняются в разные стороны до 15°. Вместе с ними поворачиваются рычаги.",
        "sourcePath": "Models/pa22.xml",
        "acts": [
          {
            "names": [
              "aileron_l",
              "link_upper_l",
              "link_lower_l"
            ],
            "pivot": [
              1.061,
              0.7705,
              2.7635
            ],
            "axis": [
              0,
              -0.051172536614,
              -0.998689827472
            ],
            "curve": [
              [
                -1,
                -15.0
              ],
              [
                0,
                0.0
              ],
              [
                1,
                15.0
              ]
            ],
            "property": "surface-positions/left-aileron-pos-norm"
          },
          {
            "names": [
              "aileron_r",
              "link_upper_r",
              "link_lower_r"
            ],
            "pivot": [
              1.061,
              0.7705,
              -2.7635
            ],
            "axis": [
              0,
              0.051172536614,
              -0.998689827472
            ],
            "curve": [
              [
                -1,
                15.0
              ],
              [
                0,
                0.0
              ],
              [
                1,
                -15.0
              ]
            ],
            "property": "surface-positions/right-aileron-pos-norm"
          }
        ]
      },
      {
        "id": "elevator",
        "label": "Руль высоты",
        "kind": "control",
        "description": "Ход поверхности в модели составляет от −24° до +12°.",
        "sourcePath": "Models/pa22.xml",
        "acts": [
          {
            "names": [
              "elevator"
            ],
            "pivot": [
              3.848,
              0.255,
              0
            ],
            "axis": [
              0,
              0,
              -1.0
            ],
            "curve": [
              [
                -1.0,
                -24.0
              ],
              [
                0.0,
                0.0
              ],
              [
                1.0,
                12.0
              ]
            ],
            "property": "surface-positions/elevator-pos-norm"
          }
        ]
      },
      {
        "id": "rudder",
        "label": "Руль направления",
        "kind": "control",
        "description": "Поверхность отклоняется на 16° в каждую сторону вместе с хвостовыми огнями.",
        "sourcePath": "Models/pa22.xml",
        "acts": [
          {
            "names": [
              "rudder",
              "nav_light_rear",
              "nav_light_rear.001"
            ],
            "pivot": [
              3.993,
              0,
              0
            ],
            "axis": [
              0,
              1.0,
              0
            ],
            "curve": [
              [
                -1,
                -16.0
              ],
              [
                0,
                0.0
              ],
              [
                1,
                16.0
              ]
            ],
            "property": "surface-positions/rudder-pos-norm"
          }
        ]
      }
    ],
    "groups": [
      {
        "id": "shell",
        "label": "Обшивка кабины",
        "description": "Наружная оболочка, обшивка внутри, двери и остекление.",
        "names": [
          "fuselage",
          "fuselage_details",
          "cabin",
          "dome",
          "glass",
          "c_glass",
          "r_glass",
          "pilot_door",
          "pass_door",
          "cabin_pilot_door",
          "cabin_pass_door",
          "pilot_door_glass",
          "pass_door_glass",
          "c_pilot_door_glass",
          "c_pass_door_glass",
          "r_pilot_door_glass",
          "r_pass_door_glass",
          "pilot_window",
          "cabin_pilot_window",
          "pilot_window_glass",
          "c_pilot_window_glass",
          "r_pilot_window_glass",
          "baggage_door"
        ],
        "sourcePath": "Models/Tri-Pacer.ac"
      },
      {
        "id": "baggage-lock",
        "label": "Замок багажного люка",
        "description": "Замок на створке справа за кабиной. Откройте люк, чтобы увидеть, как он движется вместе со створкой.",
        "names": [
          "baggage_door_lock"
        ],
        "sourcePath": "Models/Tri-Pacer.ac",
        "document": {
          "label": "Замок багажного люка · поз. 17-3",
          "url": "https://www.univair.com/content/partcatalog/22PM-flipbook/files/basic-html/page65.html"
        }
      },
      {
        "id": "baggage-cabin-seats",
        "label": "Сиденья и ремни",
        "description": "Два передних сиденья и заднее сиденье с ремнями. Доступ через двери кабины.",
        "names": [
          "pilot_seat",
          "copilot_seat",
          "rear_seats",
          "pilot_belt",
          "copilot_belt",
          "rear_belt"
        ],
        "sourcePath": "Models/Tri-Pacer.ac"
      },
      {
        "id": "pedals",
        "label": "Педали и штурвалы",
        "description": "Педали стоят на полу перед передними сиденьями. Штурвалы находятся над педалями у приборной панели.",
        "names": [
          "rudder_pedal_l",
          "rudder_pedal_l.001",
          "rudder_pedal_r",
          "rudder_pedal_r.001",
          "yoke_l",
          "yoke_r",
          "yoke_hubs"
        ],
        "sourcePath": "Models/Tri-Pacer.ac"
      },
      {
        "id": "panel",
        "label": "Приборная панель",
        "description": "Перед сиденьями. В модели авторы использовали более позднюю радиопанель.",
        "names": [
          "front_panel",
          "middle_panel",
          "instrument_panel",
          "instrument_glass"
        ],
        "sourcePath": "Models/Tri-Pacer.ac"
      }
    ],
    "documents": [
      {
        "label": "Каталог деталей Piper PA-22",
        "url": "https://www.univair.com/content/partcatalog/22PM-flipbook/22pm.html"
      },
      {
        "label": "Система координат и анимация FlightGear",
        "url": "https://wiki.flightgear.org/Howto:Animate_models"
      }
    ],
    "sourceAssets": [
      {
        "label": "Движения в FlightGear",
        "path": "assets/models/hangar-study/pa22/Models/pa22.xml"
      },
      {
        "label": "Авторы модели",
        "path": "assets/models/hangar-study/pa22/README"
      },
      {
        "label": "Лицензия GPL",
        "path": "assets/models/hangar-study/pa22/COPYING"
      },
      {
        "label": "Паспорт модели FlightGear",
        "path": "assets/models/hangar-study/pa22/pa22-160-set.xml"
      },
      {
        "label": "Каналы управления YASim",
        "path": "assets/models/hangar-study/pa22/pa22-160-yasim.xml"
      }
    ],
    "variant": "PA-22-160 · модель самолёта 1959 года"
  }
];
})(globalThis);
