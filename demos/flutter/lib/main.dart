import 'package:material_ui/material_ui.dart';

import 'tokens.dart';

void main() => runApp(const ShopyLineApp());

class ShopyLineApp extends StatelessWidget {
  const ShopyLineApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'ShopyLine',
      debugShowCheckedModeBanner: false,
      theme: shopyLineTheme(Brightness.light),
      darkTheme: shopyLineTheme(Brightness.dark),
      themeMode: ThemeMode.system,
      home: const _HomeScreen(),
    );
  }
}

class _HomeScreen extends StatefulWidget {
  const _HomeScreen();

  @override
  State<_HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<_HomeScreen>
    with SingleTickerProviderStateMixin {
  static const _cartTabIndex = 2;
  static const _productStagger = Duration(milliseconds: 80);
  static const _products = [
    (id: 'product-1', name: 'Sneakers Urban', price: '59,90 €'),
    (id: 'product-2', name: 'Sac Weekend', price: '89,00 €'),
  ];

  final _searchFocus = FocusNode();
  late final _entry = AnimationController(
    vsync: this,
    duration: AppMotion.slow,
  );
  late final _promoEntry = _entry.drive(CurveTween(curve: AppMotion.slowCurve));
  late final _productEntries = List.generate(_products.length, (index) {
    final delay = _productStagger * index;
    final timeline = AppMotion.slow.inMilliseconds;
    return _entry.drive(
      CurveTween(
        curve: Interval(
          delay.inMilliseconds / timeline,
          (delay + AppMotion.normal).inMilliseconds / timeline,
          curve: AppMotion.normalCurve,
        ),
      ),
    );
  });

  int _selectedTab = 0;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) {
      _entry.value = 1;
    } else if (!_entry.isAnimating && !_entry.isCompleted) {
      _entry.forward();
    }
  }

  @override
  void dispose() {
    _searchFocus.dispose();
    _entry.dispose();
    super.dispose();
  }

  void _selectTab(int index) {
    setState(() => _selectedTab = index);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final text = theme.textTheme;

    // Chaque Key reprend l'id de l'élément du design (examples/shopyline.wordmobile.json),
    // pour que test/design_test.dart vérifie que rien n'a été oublié.
    return Scaffold(
      key: const ValueKey('page'),
      appBar: AppBar(
        key: const ValueKey('top'),
        title: const Text('ShopyLine'),
        titleTextStyle: text.titleMedium,
        backgroundColor: colors.surface,
        scrolledUnderElevation: 0,
        actions: [
          IconButton(
            tooltip: 'Rechercher',
            onPressed: _searchFocus.requestFocus,
            icon: const Icon(Icons.search),
          ),
          IconButton(
            tooltip: 'Panier',
            onPressed: () => _selectTab(_cartTabIndex),
            icon: const Icon(Icons.shopping_cart_outlined),
          ),
        ],
      ),
      body: SafeArea(
        top: false,
        bottom: false,
        child: SingleChildScrollView(
          key: const ValueKey('content'),
          padding: const EdgeInsets.all(AppSpace.s4),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: AppSpace.s4,
            children: [
              Text(
                'Bonjour Hadi',
                key: const ValueKey('hello'),
                style: text.headlineSmall,
              ),
              TextField(
                key: const ValueKey('search'),
                focusNode: _searchFocus,
                style: text.bodyMedium,
                textInputAction: TextInputAction.search,
                decoration: InputDecoration(
                  hintText: 'Rechercher un produit',
                  hintStyle: text.bodyMedium?.copyWith(
                    color: colors.onSurfaceVariant,
                  ),
                  prefixIcon: const Icon(Icons.search),
                  filled: true,
                  fillColor: colors.surface,
                  border: const OutlineInputBorder(
                    borderRadius: BorderRadius.all(
                      Radius.circular(AppRadius.full),
                    ),
                    borderSide: BorderSide.none,
                  ),
                ),
              ),
              FadeTransition(
                key: const ValueKey('promo'),
                opacity: _promoEntry,
                child: ScaleTransition(
                  scale: _promoEntry.drive(Tween<double>(begin: 0.9, end: 1)),
                  child: const _PromoCard(),
                ),
              ),
              Text(
                'Nouveautés',
                key: const ValueKey('section-title'),
                style: text.titleMedium,
              ),
              Semantics(
                container: true,
                label: 'carrousel horizontal de cartes produit',
                child: SingleChildScrollView(
                  key: const ValueKey('products'),
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.only(bottom: AppSpace.s1),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    spacing: AppSpace.s3,
                    children: [
                      for (final (index, product) in _products.indexed)
                        FadeTransition(
                          opacity: _productEntries[index],
                          child: SlideTransition(
                            position: _productEntries[index].drive(
                              Tween<Offset>(
                                begin: const Offset(0, 0.1),
                                end: Offset.zero,
                              ),
                            ),
                            child: _ProductCard(
                              id: product.id,
                              name: product.name,
                              price: product.price,
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
      bottomNavigationBar: NavigationBar(
        key: const ValueKey('tabs'),
        selectedIndex: _selectedTab,
        onDestinationSelected: _selectTab,
        labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.home_outlined),
            label: 'Accueil',
          ),
          NavigationDestination(
            icon: Icon(Icons.grid_view),
            label: 'Catégories',
          ),
          NavigationDestination(
            icon: Icon(Icons.shopping_cart_outlined),
            label: 'Panier',
          ),
          NavigationDestination(
            icon: Icon(Icons.person_outline),
            label: 'Profil',
          ),
        ],
      ),
    );
  }
}

class _PromoCard extends StatelessWidget {
  const _PromoCard();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;

    return Semantics(
      container: true,
      label: 'bannière promotionnelle',
      child: Container(
        decoration: BoxDecoration(
          color: colors.primary,
          borderRadius: BorderRadius.circular(AppRadius.lg),
        ),
        padding: const EdgeInsets.all(AppSpace.s5),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: AppSpace.s2,
          children: [
            Text(
              '-30 % ce week-end',
              key: const ValueKey('promo-title'),
              style: theme.textTheme.titleMedium?.copyWith(
                color: colors.onPrimary,
              ),
            ),
            Semantics(
              label: "appel à l'action de la bannière",
              child: OutlinedButton(
                key: const ValueKey('promo-cta'),
                // La démo reproduit uniquement l'écran Accueil.
                onPressed: () {},
                style: OutlinedButton.styleFrom(
                  foregroundColor: colors.onPrimary,
                  side: BorderSide(color: colors.onPrimary),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(AppRadius.md),
                  ),
                ),
                child: const Text('Voir les offres'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ProductCard extends StatefulWidget {
  const _ProductCard({
    required this.id,
    required this.name,
    required this.price,
  });

  final String id;
  final String name;
  final String price;

  @override
  State<_ProductCard> createState() => _ProductCardState();
}

class _ProductCardState extends State<_ProductCard> {
  bool _pressed = false;

  void _setPressed(bool pressed) {
    if (_pressed != pressed) {
      setState(() => _pressed = pressed);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final text = theme.textTheme;
    final reduceMotion = MediaQuery.disableAnimationsOf(context);

    return GestureDetector(
      key: ValueKey(widget.id),
      onTapDown: reduceMotion ? null : (_) => _setPressed(true),
      onTapUp: reduceMotion ? null : (_) => _setPressed(false),
      onTapCancel: reduceMotion ? null : () => _setPressed(false),
      child: AnimatedScale(
        scale: _pressed && !reduceMotion ? 0.97 : 1,
        duration: reduceMotion ? Duration.zero : AppMotion.fast,
        curve: AppMotion.fastCurve,
        child: Semantics(
          container: true,
          label: 'carte produit',
          child: Container(
            width: 160,
            padding: const EdgeInsets.all(AppSpace.s3),
            decoration: BoxDecoration(
              color: colors.surface,
              borderRadius: BorderRadius.circular(AppRadius.md),
              boxShadow: const [
                BoxShadow(
                  color: Color(0x14000000),
                  blurRadius: 2,
                  offset: Offset(0, 1),
                ),
              ],
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: AppSpace.s2,
              children: [
                Semantics(
                  key: ValueKey('${widget.id}-img'),
                  container: true,
                  image: true,
                  label: 'Photo du produit',
                  child: Container(
                    height: 120,
                    decoration: BoxDecoration(
                      color: theme.scaffoldBackgroundColor,
                      borderRadius: BorderRadius.circular(AppRadius.sm),
                    ),
                  ),
                ),
                Text(
                  widget.name,
                  key: ValueKey('${widget.id}-name'),
                  style: text.bodyMedium,
                ),
                Text(
                  widget.price,
                  key: ValueKey('${widget.id}-price'),
                  style: text.titleMedium?.copyWith(color: colors.primary),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
