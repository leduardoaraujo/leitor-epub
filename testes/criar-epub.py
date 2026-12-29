# Gera um EPUB de teste (texto inventado, com um script que NÃO pode rodar).
import sys, zipfile
caps = ['O farol', 'A maré', 'O regresso']
with zipfile.ZipFile(sys.argv[1], 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('mimetype', 'application/epub+zip', zipfile.ZIP_STORED)
    z.writestr('META-INF/container.xml', '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="c.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
    z.writestr('c.opf', '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="i"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="i">teste-1</dc:identifier><dc:title>O Farol de Teste</dc:title><dc:creator>Autora Fictícia</dc:creator><dc:language>pt-BR</dc:language></metadata><manifest><item id="n" href="n.xhtml" media-type="application/xhtml+xml" properties="nav"/>' + ''.join(f'<item id="c{i}" href="c{i}.xhtml" media-type="application/xhtml+xml"/>' for i in range(3)) + '</manifest><spine>' + ''.join(f'<itemref idref="c{i}"/>' for i in range(3)) + '</spine></package>')
    z.writestr('n.xhtml', '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>n</title></head><body><nav epub:type="toc"><ol>' + ''.join(f'<li><a href="c{i}.xhtml">{c}</a></li>' for i, c in enumerate(caps)) + '</ol></nav></body></html>')
    for i, c in enumerate(caps):
        ps = ''.join(f'<p>Parágrafo {n + 1} de {c.lower()}. A luz girava devagar sobre a água escura, e quem olhava da praia contava os segundos entre um clarão e outro, certo de que alguém lá em cima também contava.</p>' for n in range(40))
        z.writestr(f'c{i}.xhtml', f'<html xmlns="http://www.w3.org/1999/xhtml"><head><title>{c}</title><script>parent.INVADIDO = true</script></head><body><h1>{c}</h1>{ps}</body></html>')
