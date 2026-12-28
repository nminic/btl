package com.btl.portal.domain.course;

import javax.xml.stream.XMLOutputFactory;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamWriter;
import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.util.List;

/**
 * THE FILE A VISITOR TAKES TO HIS WATCH: the course with its heights, and the points beside it with what each is.
 *
 * <p>Written anew and never the file that was sent with something taken out of it, so what the portal does not know about
 * (an author, a program, the time somebody ran it, a description, an extension) cannot be left in by being overlooked.
 */
public final class CourseForAWatch {

	private static final String GPX = "http://www.topografix.com/GPX/1/1";

	private CourseForAWatch() {
	}

	public static byte[] of(List<CoursePoint> track, List<CourseMeasured.Placed> points) {
		ByteArrayOutputStream file = new ByteArrayOutputStream();
		onto(file, track, points);

		return file.toByteArray();
	}

	/** Memory never refuses what is written to it, so where the file is written is a parameter: a test hands one that does. */
	static void onto(OutputStream file, List<CoursePoint> track, List<CourseMeasured.Placed> points) {
		try {
			written(file, track, points);
		}
		catch (XMLStreamException refused) {
			throw new IllegalStateException("the course for a watch was not written", refused);
		}
	}

	private static void written(OutputStream file, List<CoursePoint> track, List<CourseMeasured.Placed> points)
			throws XMLStreamException {
		XMLStreamWriter xml = XMLOutputFactory.newDefaultFactory()
				.createXMLStreamWriter(file, StandardCharsets.UTF_8.name());
		xml.writeStartDocument(StandardCharsets.UTF_8.name(), "1.0");
		xml.writeStartElement("gpx");
		xml.writeDefaultNamespace(GPX);
		xml.writeAttribute("version", "1.1");
		xml.writeAttribute("creator", "BTL");

		for (CourseMeasured.Placed point : points) {
			at(xml, "wpt", point.lat(), point.lon());
			said(xml, "name", point.name());
			said(xml, "type", point.kind().code());
			xml.writeEndElement();
		}

		xml.writeStartElement("trk");
		xml.writeStartElement("trkseg");

		for (CoursePoint point : track) {
			at(xml, "trkpt", point.lat(), point.lon());

			if (!point.isOfUnknownHeight()) {
				said(xml, "ele", number(point.ele(), 1));
			}

			xml.writeEndElement();
		}

		xml.writeEndDocument();
		xml.close();
	}

	private static void at(XMLStreamWriter xml, String element, double lat, double lon) throws XMLStreamException {
		xml.writeStartElement(element);
		xml.writeAttribute("lat", number(lat, 6));
		xml.writeAttribute("lon", number(lon, 6));
	}

	private static void said(XMLStreamWriter xml, String element, String text) throws XMLStreamException {
		xml.writeStartElement(element);
		xml.writeCharacters(text);
		xml.writeEndElement();
	}

	private static String number(double value, int places) {
		return BigDecimal.valueOf(value).setScale(places, RoundingMode.HALF_UP).toPlainString();
	}
}
