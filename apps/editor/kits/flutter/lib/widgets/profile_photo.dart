import 'dart:convert';
import 'dart:math';
import 'dart:ui' as ui;

import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';

import '../account.dart';
import 'motion.dart';

const _side = 400.0;

/// Coupe au milieu, réduit, et laisse de côté ce que le téléphone écrit dans
/// une photo (lieu, date).
Future<String?> _choose() async {
  final file = await ImagePicker().pickImage(
    source: ImageSource.gallery,
    requestFullMetadata: false,
  );
  if (file == null) return null;
  final codec = await ui.instantiateImageCodec(await file.readAsBytes());
  final whole = (await codec.getNextFrame()).image;
  final side = min(whole.width, whole.height).toDouble();
  final recorder = ui.PictureRecorder();
  Canvas(recorder).drawImageRect(
    whole,
    Rect.fromCenter(
      center: Offset(whole.width / 2, whole.height / 2),
      width: side,
      height: side,
    ),
    const Rect.fromLTWH(0, 0, _side, _side),
    Paint()..filterQuality = FilterQuality.medium,
  );
  final small = await recorder.endRecording().toImage(
    _side.toInt(),
    _side.toInt(),
  );
  final bytes = await small.toByteData(format: ui.ImageByteFormat.png);
  whole.dispose();
  small.dispose();
  codec.dispose();
  return bytes == null ? null : base64Encode(bytes.buffer.asUint8List());
}

/// Les initiales du client connecté, ou sa photo. On les touche pour la choisir
/// ou l'enlever.
class ProfilePhoto extends StatelessWidget {
  const ProfilePhoto({super.key, this.radius = 0, required this.child});

  final double radius;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    if (!account.signedIn) return child;
    final photo = account.photo;
    return Press(
      label: photo == null ? 'Choisir votre photo' : 'Retirer votre photo',
      onTap: () => photo == null ? keepPhoto(_choose) : removePhoto(),
      child: Stack(
        children: [
          ExcludeSemantics(child: child),
          if (photo != null)
            Positioned.fill(
              child: ClipRRect(
                borderRadius: BorderRadius.circular(radius),
                child: Image.network(
                  photo,
                  fit: BoxFit.cover,
                  errorBuilder: (_, _, _) => const SizedBox.shrink(),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
