-- ==================================================
-- RetroTrack Games - Local development seed data
-- ==================================================

-- Initial application settings.
-- Enable registration for local development and testing.

INSERT INTO public.site_settings (
    key,
    value
)
VALUES (
    'registration_enabled',
    true
)
ON CONFLICT (key) DO NOTHING;

-- Platform catalog (local development only).
INSERT INTO public.platforms (id, name, manufacturer, release_year, image_url, igdb_id)
OVERRIDING SYSTEM VALUE
VALUES
    (1, 'NES', 'Nintendo', 1983, NULL, 18),
    (2, 'SNES', 'Nintendo', 1990, NULL, 19),
    (3, 'Nintendo 64', 'Nintendo', 1996, NULL, 4),
    (4, 'Game Boy', 'Nintendo', 1989, NULL, 33),
    (5, 'Game Boy Color', 'Nintendo', 1998, NULL, 22),
    (6, 'Game Boy Advance', 'Nintendo', 2001, NULL, 24),
    (7, 'PlayStation', 'Sony', 1994, NULL, 7),
    (8, 'PlayStation 2', 'Sony', 2000, NULL, 8),
    (9, 'Sega Mega Drive', 'Sega', 1988, NULL, 29),
    (10, 'Sega Dreamcast', 'Sega', 1998, NULL, 23),
    (16, 'iOS', 'Apple', 2007, NULL, 39),
    (17, 'MSX2', 'Multiple', 1985, NULL, 53),
    (18, 'FM Towns', 'Fujitsu', 1989, NULL, 118),
    (19, 'Sharp X68000', 'Sharp', 1987, NULL, 121),
    (20, 'PC-88', 'NEC', 1981, NULL, 125),
    (21, 'Magnavox Odyssey', 'Magnavox', 1972, NULL, 88),
    (22, 'Android', 'Google', 2008, NULL, 34),
    (23, 'Vectrex', 'GCE', 1982, NULL, 70),
    (24, 'Nintendo GameCube', 'Nintendo', 2001, NULL, 21),
    (25, 'Apple II', 'Apple', 1977, NULL, 75),
    (26, 'PlayStation 3', 'Sony', 2006, NULL, 9),
    (27, 'Xbox Series X/S', 'Microsoft', 2020, NULL, 169),
    (28, 'Virtual Boy', 'Nintendo', 1995, NULL, 87),
    (29, 'SG-1000', 'Sega', 1983, NULL, 84),
    (30, 'Nintendo Wii U', 'Nintendo', 2012, NULL, 41),
    (31, 'Nintendo 3DS', 'Nintendo', 2011, NULL, 37),
    (32, 'Philips CD-i', 'Philips', 1991, NULL, 117),
    (34, 'ZX81', 'Sinclair', 1981, NULL, 373),
    (35, 'FM-7', 'Fujitsu', 1982, NULL, 152),
    (36, 'Nintendo DS', 'Nintendo', 2004, NULL, 20),
    (37, 'Bally Astrocade', 'Bally', 1977, NULL, 91),
    (38, 'Sega Mega-CD', 'Sega', 1991, NULL, 78),
    (39, 'Nintendo Switch', 'Nintendo', 2017, NULL, 130),
    (40, 'Nintendo Wii', 'Nintendo', 2006, NULL, 5),
    (41, 'Atari 7800', 'Atari', 1984, NULL, 60),
    (42, 'PC-FX', 'NEC', 1994, NULL, 274),
    (43, 'Commodore VIC-20', 'Commodore', 1980, NULL, 71),
    (44, 'PlayStation 5', 'Sony', 2020, NULL, 167),
    (45, '3DO', 'The 3DO Company', 1993, NULL, 50),
    (46, 'Gizmondo', 'Tiger Telematics', 2005, NULL, 474),
    (47, 'Neo Geo CD', 'SNK', 1994, NULL, 136),
    (48, 'PC Engine', 'NEC', 1987, NULL, 86),
    (49, 'Sega Game Gear', 'Sega', 1990, NULL, 35),
    (51, 'Nokia N-Gage', 'Nokia', 2003, NULL, 42),
    (52, 'Atari 8-bit', 'Atari', 1979, NULL, 65),
    (53, 'Apple Bandai Pippin', 'Apple / Bandai', 1996, NULL, 476),
    (54, 'Acorn Archimedes', 'Acorn', 1987, NULL, 116),
    (55, 'Dragon 32/64', 'Dragon Data', 1982, NULL, 153),
    (56, 'PlayStation Vita', 'Sony', 2011, NULL, 46),
    (57, 'Magnavox Odyssey 2', 'Magnavox', 1978, NULL, 133),
    (58, 'Fairchild Channel F', 'Fairchild', 1976, NULL, 127),
    (59, 'SuperGrafx', 'NEC', 1989, NULL, 128),
    (60, 'WonderSwan', 'Bandai', 1999, NULL, 57),
    (61, 'PlayStation Portable', 'Sony', 2004, NULL, 38),
    (62, 'Atari Lynx', 'Atari', 1989, NULL, 61),
    (64, 'Evercade', 'Blaze Entertainment', 2020, NULL, 309),
    (65, 'Commodore 128', 'Commodore', 1985, NULL, 15),
    (66, 'Sharp X1', 'Sharp', 1982, NULL, 77),
    (67, 'TRS-80', 'Tandy', 1977, NULL, 126),
    (68, 'Arcade', 'Multiple', 1971, NULL, 52),
    (69, 'Enterprise 128', 'Enterprise Computers', 1985, NULL, NULL),
    (70, 'Atari Jaguar', 'Atari', 1993, NULL, 62),
    (71, 'Steam Deck', 'Valve', 2022, NULL, NULL),
    (72, 'Sega Master System', 'Sega', 1985, NULL, 64),
    (73, 'Amiga CD32', 'Commodore', 1993, NULL, 114),
    (74, 'Handheld Gaming PCs', NULL, 2023, NULL, 390),
    (75, 'TurboGrafx-CD', 'NEC', 1988, NULL, 150),
    (76, 'TurboExpress', 'NEC', 1990, NULL, NULL),
    (78, 'Xbox 360', 'Microsoft', 2005, NULL, 12),
    (79, 'PC-98', 'NEC', 1982, NULL, 149),
    (80, 'Neo Geo Pocket Color', 'SNK', 1999, NULL, 120),
    (81, 'Neo Geo AES', 'SNK', 1990, NULL, 80),
    (82, 'Intellivision', 'Mattel', 1979, NULL, 67),
    (83, 'Retro Handheld', NULL, NULL, NULL, 381),
    (84, 'MSX', 'Multiple', 1983, NULL, 27),
    (85, 'Nintendo DSi', 'Nintendo', 2008, NULL, 159),
    (86, 'Sega Nomad', 'Sega', 1995, NULL, NULL),
    (87, 'Watara Supervision', 'Watara', 1992, NULL, 415),
    (88, 'ZX Spectrum', 'Sinclair', 1982, NULL, 26),
    (89, 'Atari Jaguar CD', 'Atari', 1995, NULL, 410),
    (90, 'ColecoVision', 'Coleco', 1982, NULL, 68),
    (91, 'PlayStation VR', 'Sony', 2016, NULL, 165),
    (92, 'BBC Micro', 'Acorn', 1981, NULL, 69),
    (93, 'Atari 5200', 'Atari', 1982, NULL, 66),
    (95, 'Xbox', 'Microsoft', 2001, NULL, 11),
    (96, 'Amiga', 'Commodore', 1985, NULL, 16),
    (97, 'Sega Saturn', 'Sega', 1994, NULL, 32),
    (98, 'Atari ST', 'Atari', 1985, NULL, 63),
    (99, 'Neo Geo MVS', 'SNK', 1990, NULL, 79),
    (100, 'PlayStation 4', 'Sony', 2013, NULL, 48),
    (101, 'Amstrad CPC', 'Amstrad', 1984, NULL, 25),
    (102, 'Atari 2600', 'Atari', 1977, NULL, 59),
    (103, 'Nintendo Switch 2', 'Nintendo', 2025, NULL, 508),
    (104, 'DOS PC', 'IBM / Compatible', 1981, NULL, 13),
    (105, 'Game & Watch', 'Nintendo', 1980, NULL, 307),
    (106, 'Neo Geo Pocket', 'SNK', 1998, NULL, 119),
    (107, 'WonderSwan Color', 'Bandai', 2000, NULL, 123),
    (108, 'Windows PC', 'Microsoft / Compatible', 1985, NULL, 6),
    (109, 'Macintosh', 'Apple', 1984, NULL, 14),
    (110, 'Linux PC', 'Multiple', 1991, NULL, 3)
ON CONFLICT DO NOTHING;

-- Synchronize the identity sequence on the fresh local database.
SELECT pg_catalog.setval(
    pg_catalog.pg_get_serial_sequence('public.platforms', 'id'),
    (SELECT MAX(id) FROM public.platforms),
    true
);
